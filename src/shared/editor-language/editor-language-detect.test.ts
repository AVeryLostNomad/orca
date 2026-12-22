import { describe, expect, it } from 'vitest'
import { detectLanguage } from './editor-language-detect'

describe('detectLanguage', () => {
  it.each([
    'main.odin',
    'template.j2',
    'template.jinja',
    'template.jinja2',
    'page.html.j2',
    'nginx.conf.j2',
    'Index.ets',
    'types.d.ets'
  ])('leaves plugin-provided %s as plaintext so catalog suggestions apply', (filePath) => {
    expect(detectLanguage(filePath)).toBe('plaintext')
  })

  it.each([
    ['Makefile', 'makefile'],
    ['GNUmakefile', 'makefile'],
    ['rules.mk', 'makefile'],
    ['build.make', 'makefile'],
    ['Snakefile', 'python'],
    ['rules/align.smk', 'python'],
    ['pages/index.hml', 'html'],
    ['App.entitlements', 'xml'],
    ['Main.storyboard', 'xml'],
    ['Launch.xib', 'xml'],
    ['App.xcscheme', 'xml'],
    ['Library.podspec', 'ruby'],
    ['fastlane/Fastfile', 'ruby'],
    ['fastlane/Appfile', 'ruby'],
    ['pubspec.lock', 'yaml'],
    ['ios/Podfile.lock', 'yaml'],
    ['BUILD.bazel', 'python'],
    ['tools/defs.bzl', 'python'],
    ['lib.star', 'python']
  ] as const)('keeps core mapping for %s as %s', (filePath, expected) => {
    expect(detectLanguage(filePath)).toBe(expected)
  })

  // Unity assets must never resolve to yaml/css: those language servers reject !u! tags and -unity-* properties.
  it.each([
    ['Assets/Scripts/Player.cs', 'csharp'],
    ['Assets/Game.asmdef', 'json'],
    ['Assets/Game.asmref', 'json'],
    ['Assets/Controls.inputactions', 'json'],
    ['Assets/UI/Menu.uxml', 'xml'],
    ['Assets/UI/Menu.uss', 'uss'],
    ['Assets/UI/Default.tss', 'uss'],
    ['Assets/Shaders/Water.shader', 'shaderlab'],
    ['Assets/Shaders/Common.hlsl', 'hlsl'],
    ['Assets/Shaders/Legacy.cginc', 'hlsl'],
    ['Assets/Shaders/Blur.compute', 'hlsl'],
    ['Assets/Scenes/Main.unity', 'unity-yaml'],
    ['Assets/Prefabs/Enemy.prefab', 'unity-yaml'],
    ['Assets/Animation/Hero.overrideController', 'unity-yaml'],
    ['Assets/Physics/Ice.physicsMaterial2D', 'unity-yaml'],
    ['Assets/Textures/Target.renderTexture', 'unity-yaml'],
    ['Assets/Scripts/Player.cs.meta', 'unity-yaml'],
    ['C:\\Unity\\Project\\Assets\\WATER.SHADER', 'shaderlab']
  ])('maps Unity file %s to %s', (filePath, language) => {
    expect(detectLanguage(filePath)).toBe(language)
  })

  it.each([
    ['#!/usr/bin/env -S uv run --script', 'python'],
    ['#!/usr/bin/env -S uv run --with sh --script', 'python'],
    ['#!/usr/bin/env Rscript', 'r'],
    ['#!/usr/bin/env python3', 'python']
  ] as const)('maps %s to %s', (shebang, expected) => {
    expect(detectLanguage('bin/tool', `${shebang}\n`)).toBe(expected)
  })
})
