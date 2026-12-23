#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
轻量 Java 语法自检：在推送到 GitHub 前先跑一遍，抓最常见的低级错误。
不做完整语义分析，只查：括号配对、字符串/字符/注释正确性、
未 import 的短类名、可疑的 JS 桥接拼接。

用法:  python3 scripts/check_java.py
退出码: 0=通过  1=有问题
"""
import re
import sys
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JAVA_DIR = os.path.join(ROOT, 'app', 'src', 'main', 'java')

# Android/Java 常见无需 import 的类型
BUILTIN = {
    'String', 'Integer', 'Boolean', 'Long', 'Double', 'Float', 'Short', 'Byte',
    'Character', 'Object', 'Void', 'Class', 'Math', 'System', 'Thread', 'Runnable',
    'Exception', 'RuntimeException', 'Throwable', 'StringBuilder', 'StringBuffer',
    'CharSequence', 'Override', 'SuppressWarnings', 'Deprecated', 'FunctionalInterface',
    'uint', 'var',
}
# 本项目常用、由 android.* / java.* 提供但写了全限定名的，忽略
ANDROID_COMMON = {
    'Context', 'Intent', 'Uri', 'Bundle', 'Log', 'Toast', 'View', 'Activity',
    'WebView', 'Bitmap', 'Color', 'Build', 'IntentFilter',
}


def strip_java(src):
    """去掉字符串/字符/注释，返回净化后的代码（保留行数）"""
    out = []
    i, n = 0, len(src)
    state = 'code'  # code | line_comment | block_comment | string | char
    while i < n:
        c = src[i]
        nxt = src[i + 1] if i + 1 < n else ''
        if state == 'code':
            if c == '/' and nxt == '/':
                state = 'line_comment'
                out.append('  ')
                i += 2
                continue
            if c == '/' and nxt == '*':
                state = 'block_comment'
                out.append('  ')
                i += 2
                continue
            if c == '"':
                state = 'string'
                out.append(' ')
                i += 1
                continue
            if c == "'":
                state = 'char'
                out.append(' ')
                i += 1
                continue
            out.append(c)
            i += 1
            continue
        if state == 'line_comment':
            if c == '\n':
                state = 'code'
                out.append('\n')
            else:
                out.append(' ')
            i += 1
            continue
        if state == 'block_comment':
            if c == '*' and nxt == '/':
                state = 'code'
                out.append('  ')
                i += 2
                continue
            out.append('\n' if c == '\n' else ' ')
            i += 1
            continue
        if state == 'string':
            if c == '\\':
                out.append('  ')
                i += 2
                continue
            if c == '"':
                state = 'code'
                out.append(' ')
                i += 1
                continue
            out.append('\n' if c == '\n' else ' ')
            i += 1
            continue
        if state == 'char':
            if c == '\\':
                out.append('  ')
                i += 2
                continue
            if c == "'":
                state = 'code'
                out.append(' ')
                i += 1
                continue
            out.append('\n' if c == '\n' else ' ')
            i += 1
            continue
    return ''.join(out)


def check_file(path):
    raw = open(path, encoding='utf-8').read()
    code = strip_java(raw)
    errs = []
    lines = raw.splitlines()

    # 1) 括号配对
    pairs = [('{', '}'), ('(', ')'), ('[', ']')]
    for a, b in pairs:
        if code.count(a) != code.count(b):
            errs.append(f'括号不配对: {a}{b}  ->  {code.count(a)} / {code.count(b)}')

    # 2) 字符串是否单行闭合（长字符串跨行往往是拼接漏了引号）
    for idx, l in enumerate(lines, 1):
        # 先摘掉字符串字面量，避免 http:// 里的 // 被误判成行注释
        body = re.sub(r'"(?:[^"\\]|\\.)*"', '""', l)
        body = re.sub(r'//.*$', '', body)
        if body.count('"') % 2 != 0:
            # 允许行尾以 + 续接
            if not re.search(r'[+\-,;{(]\s*$', body):
                errs.append(f'L{idx}: 引号数量为奇数，可能漏了闭合引号 -> {l.strip()[:70]}')

    # 3) 常见"写了短类名却没 import"
    imported = set(re.findall(r'import\s+(?:static\s+)?[\w.]*\.(\w+)\s*;', raw))
    # 本文件里定义的类名
    defined = set(re.findall(r'(?:class|interface|enum)\s+(\w+)', raw))
    known = imported | defined | BUILTIN
    # 只检查 Activity 这类明显会用到的短类名引用
    for name in sorted(ANDROID_COMMON):
        if name in known:
            continue
        if re.search(r'(?<![\w."\'/])' + name + r'\s*\.', code):
            errs.append(
                f'使用了短类名 {name}. 但没有 import（建议改全限定名或补 import）')

    # 4) evaluateJavascript 拼接里直接插裸文本（易注入/撑破 JS）
    for idx, l in enumerate(lines, 1):
        if 'evaluateJavascript' in l or '__onPicked(' in l or 'window.__' in l:
            if re.search(r'\+\s*\w*(txt|payload|text|name|msg)\w*\s*\+', l):
                errs.append(
                    f'L{idx}: JS 拼接疑似直接插入裸文本，应先 Base64 编码 -> {l.strip()[:70]}')

    return errs


def main():
    if not os.path.isdir(JAVA_DIR):
        print('未找到 Java 目录')
        return 1
    total = 0
    bad = 0
    for dirpath, _, files in os.walk(JAVA_DIR):
        for f in files:
            if not f.endswith('.java'):
                continue
            total += 1
            p = os.path.join(dirpath, f)
            errs = check_file(p)
            rel = os.path.relpath(p, ROOT)
            if errs:
                bad += 1
                print(f'\n❌ {rel}')
                for e in errs:
                    print(f'   - {e}')
            else:
                print(f'✅ {rel}')
    print(f'\n检查 {total} 个 Java 文件，{bad} 个有问题')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
