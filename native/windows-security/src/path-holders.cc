// Which processes keep a directory tree in use: an open file or folder below it (a shell's cwd is an
// open folder handle), or an executable started from inside it. Reads one system handle table;
// asking NTFS per path costs ~15 ms each, and reading another process's memory trips EDR (cwd in PEB).

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <winioctl.h>
#include <winternl.h>

#include "path-holders.h"

#include <map>
#include <string>
#include <vector>

namespace {

constexpr ULONG kSystemExtendedHandleInformation = 64;
constexpr ULONG kObjectNameInformation = 1;
constexpr NTSTATUS kInfoLengthMismatch = static_cast<NTSTATUS>(0xC0000004L);
constexpr DWORD kNameQueryTimeoutMs = 100;
// Each stall costs a timeout and a thread; past this the table is mostly blocked pipes.
constexpr int kMaxStalls = 50;
constexpr size_t kNameBufferBytes = sizeof(UNICODE_STRING) + 65536;

struct HandleEntry {
  PVOID object;
  ULONG_PTR pid;
  ULONG_PTR handle;
  ULONG access;
  USHORT backtrace;
  USHORT typeIndex;
  ULONG attributes;
  ULONG reserved;
};

struct HandleTable {
  ULONG_PTR count;
  ULONG_PTR reserved;
  HandleEntry entries[1];
};

using QuerySystem = NTSTATUS(NTAPI*)(ULONG, PVOID, ULONG, PULONG);
using QueryObject = NTSTATUS(NTAPI*)(HANDLE, ULONG, PVOID, ULONG, PULONG);
using QueryVolume = NTSTATUS(NTAPI*)(HANDLE, IO_STATUS_BLOCK*, PVOID, ULONG, ULONG);

constexpr ULONG kFsDeviceInformation = 4;
constexpr NTSTATUS kNotDiskFile = static_cast<NTSTATUS>(0xC0000024L);

struct DeviceInformation {
  ULONG type;
  ULONG characteristics;
};

class ScopedHandle {
 public:
  explicit ScopedHandle(HANDLE handle = nullptr) : handle_(handle) {}
  ~ScopedHandle() { reset(); }
  ScopedHandle(const ScopedHandle&) = delete;
  ScopedHandle& operator=(const ScopedHandle&) = delete;
  void reset(HANDLE handle = nullptr) {
    if (handle_ != nullptr && handle_ != INVALID_HANDLE_VALUE) CloseHandle(handle_);
    handle_ = handle;
  }
  HANDLE get() const { return handle_; }
  explicit operator bool() const { return handle_ != nullptr && handle_ != INVALID_HANDLE_VALUE; }

 private:
  HANDLE handle_;
};

// NtQueryObject waits forever on a pipe with a blocked synchronous read. The device type, which the
// kernel answers without waiting for that read, skips pipes; whatever still blocks runs on a thread
// that can be abandoned. It only makes system calls, so ending it cannot leave a lock held.
class NameReader {
 public:
  NameReader(QueryObject query, QueryVolume queryVolume)
      : query_(query), queryVolume_(queryVolume), buffer_(kNameBufferBytes) {
    start_.reset(CreateEventW(nullptr, FALSE, FALSE, nullptr));
    done_.reset(CreateEventW(nullptr, FALSE, FALSE, nullptr));
  }
  ~NameReader() {
    if (thread_) {
      target_ = nullptr;
      SetEvent(start_.get());
      if (WaitForSingleObject(thread_.get(), kNameQueryTimeoutMs) != WAIT_OBJECT_0) Abandon();
    }
  }

  bool Read(HANDLE handle, std::wstring* name) {
    if (stalls_ >= kMaxStalls || !start_ || !done_) return false;
    if (!thread_) thread_.reset(CreateThread(nullptr, 0, Run, this, 0, nullptr));
    if (!thread_) return false;
    target_ = handle;
    SetEvent(start_.get());
    if (WaitForSingleObject(done_.get(), kNameQueryTimeoutMs) != WAIT_OBJECT_0) {
      stalls_++;
      Abandon();
      return false;
    }
    if (!NT_SUCCESS(status_)) return false;
    auto* text = reinterpret_cast<UNICODE_STRING*>(buffer_.data());
    if (text->Buffer == nullptr) return false;
    name->assign(text->Buffer, text->Length / sizeof(wchar_t));
    return true;
  }

 private:
  void Abandon() {
#pragma warning(suppress : 6258)
    TerminateThread(thread_.get(), 0);
    WaitForSingleObject(thread_.get(), kNameQueryTimeoutMs);
    thread_.reset();
    ResetEvent(done_.get());
  }

  static DWORD WINAPI Run(LPVOID self) {
    auto* reader = static_cast<NameReader*>(self);
    for (;;) {
      WaitForSingleObject(reader->start_.get(), INFINITE);
      if (reader->target_ == nullptr) return 0;
      reader->status_ = reader->QueryDiskFileName(reader->target_);
      SetEvent(reader->done_.get());
    }
  }

  NTSTATUS QueryDiskFileName(HANDLE handle) {
    IO_STATUS_BLOCK io{};
    DeviceInformation device{};
    const NTSTATUS status =
        queryVolume_(handle, &io, &device, sizeof(device), kFsDeviceInformation);
    if (!NT_SUCCESS(status)) return status;
    if (device.type != FILE_DEVICE_DISK && device.type != FILE_DEVICE_DISK_FILE_SYSTEM) {
      return kNotDiskFile;
    }
    return query_(handle, kObjectNameInformation, buffer_.data(),
                  static_cast<ULONG>(buffer_.size()), nullptr);
  }

  QueryObject query_;
  QueryVolume queryVolume_;
  std::vector<BYTE> buffer_;
  ScopedHandle start_;
  ScopedHandle done_;
  ScopedHandle thread_;
  HANDLE volatile target_ = nullptr;
  NTSTATUS volatile status_ = 0;
  int stalls_ = 0;
};

bool IsAtOrInside(const std::wstring& path, const std::wstring& root) {
  if (path.size() < root.size() || (path.size() > root.size() && path[root.size()] != L'\\')) {
    return false;
  }
  const int length = static_cast<int>(root.size());
  return CompareStringOrdinal(path.c_str(), length, root.c_str(), length, TRUE) == CSTR_EQUAL;
}

struct Holder {
  DWORD pid;
  std::wstring image;
};

struct ProcessState {
  ScopedHandle process;
  std::wstring image;
  bool canDuplicate = false;
  bool holds = false;
};

class PathHoldersWorker : public Napi::AsyncWorker {
 public:
  PathHoldersWorker(Napi::Env env, std::u16string path)
      : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)),
        path_(std::move(path)) {}

  Napi::Promise Promise() { return deferred_.Promise(); }

  void Execute() override {
    const HMODULE ntdll = GetModuleHandleW(L"ntdll.dll");
    const auto querySystem =
        reinterpret_cast<QuerySystem>(GetProcAddress(ntdll, "NtQuerySystemInformation"));
    const auto queryObject =
        reinterpret_cast<QueryObject>(GetProcAddress(ntdll, "NtQueryObject"));
    const auto queryVolume =
        reinterpret_cast<QueryVolume>(GetProcAddress(ntdll, "NtQueryVolumeInformationFile"));
    if (querySystem == nullptr || queryObject == nullptr || queryVolume == nullptr) {
      return Fail("GetProcAddress", GetLastError());
    }
    // Open before the snapshot: our own entry for this handle tells which type index means File.
    ScopedHandle root(CreateFileW(reinterpret_cast<LPCWSTR>(path_.c_str()), FILE_READ_ATTRIBUTES,
                                  FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr,
                                  OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, nullptr));
    if (!root) return Fail("CreateFileW", GetLastError());

    NameReader names(queryObject, queryVolume);
    std::wstring rootName;
    if (!names.Read(root.get(), &rootName)) return Fail("NtQueryObject", ERROR_GEN_FAILURE);

    std::vector<BYTE> buffer(4 * 1024 * 1024);
    NTSTATUS status = kInfoLengthMismatch;
    for (int attempt = 0; attempt < 8 && status == kInfoLengthMismatch; attempt++) {
      ULONG needed = 0;
      status = querySystem(kSystemExtendedHandleInformation, buffer.data(),
                           static_cast<ULONG>(buffer.size()), &needed);
      // Handles open while we grow the buffer, so leave room beyond the reported size.
      if (status == kInfoLengthMismatch) {
        buffer.resize((needed > buffer.size() ? needed : buffer.size()) + 1024 * 1024);
      }
    }
    if (!NT_SUCCESS(status)) return Fail("NtQuerySystemInformation", ERROR_GEN_FAILURE);

    const auto* table = reinterpret_cast<const HandleTable*>(buffer.data());
    const DWORD self = GetCurrentProcessId();
    DWORD session = 0;
    ProcessIdToSessionId(self, &session);
    int fileType = -1;
    for (ULONG_PTR i = 0; i < table->count; i++) {
      const auto& entry = table->entries[i];
      if (entry.pid == self && reinterpret_cast<HANDLE>(entry.handle) == root.get()) {
        fileType = entry.typeIndex;
        break;
      }
    }
    if (fileType < 0) return Fail("NtQuerySystemInformation", ERROR_NOT_FOUND);

    std::map<DWORD, ProcessState> processes;
    for (ULONG_PTR i = 0; i < table->count; i++) {
      const auto& entry = table->entries[i];
      const DWORD pid = static_cast<DWORD>(entry.pid);
      auto found = processes.find(pid);
      if (found == processes.end()) {
        found = processes.try_emplace(pid).first;
        OpenProcessState(pid, session, rootName, &found->second);
      }
      auto& state = found->second;
      if (state.holds || !state.canDuplicate || entry.typeIndex != fileType ||
          (pid == self && reinterpret_cast<HANDLE>(entry.handle) == root.get())) {
        continue;
      }
      HANDLE raw = nullptr;
      if (!DuplicateHandle(state.process.get(), reinterpret_cast<HANDLE>(entry.handle),
                           GetCurrentProcess(), &raw, 0, FALSE, DUPLICATE_SAME_ACCESS)) {
        continue;
      }
      ScopedHandle copy(raw);
      std::wstring name;
      state.holds = names.Read(copy.get(), &name) && IsAtOrInside(name, rootName);
    }
    for (auto& [pid, state] : processes) {
      if (state.holds) holders_.push_back({pid, std::move(state.image)});
    }
  }

  void OnOK() override {
    auto env = Env();
    if (failedCall_ != nullptr) {
      deferred_.Reject(Napi::Error::New(env, std::string(failedCall_) +
                                                 " failed with Win32 error " +
                                                 std::to_string(failedCode_))
                           .Value());
      return;
    }
    auto result = Napi::Array::New(env, holders_.size());
    for (uint32_t i = 0; i < holders_.size(); i++) {
      auto holder = Napi::Object::New(env);
      holder.Set("pid", Napi::Number::New(env, holders_[i].pid));
      const auto& image = holders_[i].image;
      const auto name = image.substr(image.find_last_of(L'\\') + 1);
      holder.Set("name", Napi::String::New(env, reinterpret_cast<const char16_t*>(name.c_str()),
                                           name.size()));
      result.Set(i, holder);
    }
    deferred_.Resolve(result);
  }

 private:
  void Fail(const char* call, DWORD code) {
    failedCall_ = call;
    failedCode_ = code;
  }

  // Other sessions hold services and lsass: not ours to end, and opening them is an EDR signal.
  static void OpenProcessState(DWORD pid, DWORD session, const std::wstring& root,
                               ProcessState* state) {
    DWORD owner = 0;
    if (pid == 0 || !ProcessIdToSessionId(pid, &owner) || owner != session) return;
    state->process.reset(
        OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_DUP_HANDLE, FALSE, pid));
    state->canDuplicate = static_cast<bool>(state->process);
    if (!state->canDuplicate) {
      state->process.reset(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
    }
    if (!state->process) return;
    std::vector<wchar_t> image(32768);
    DWORD length = static_cast<DWORD>(image.size());
    if (QueryFullProcessImageNameW(state->process.get(), PROCESS_NAME_NATIVE, image.data(),
                                   &length)) {
      state->image.assign(image.data(), length);
      state->holds = IsAtOrInside(state->image, root);
    }
  }

  Napi::Promise::Deferred deferred_;
  std::u16string path_;
  std::vector<Holder> holders_;
  const char* failedCall_ = nullptr;
  DWORD failedCode_ = 0;
};

}  // namespace

Napi::Value FindPathHoldersAsync(const Napi::CallbackInfo& info) {
  auto env = info.Env();
  if (info.Length() < 1 || !info[0].IsString()) {
    Napi::TypeError::New(env, "findPathHoldersAsync(path: string)").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto* worker = new PathHoldersWorker(env, info[0].As<Napi::String>().Utf16Value());
  auto promise = worker->Promise();
  worker->Queue();
  return promise;
}
