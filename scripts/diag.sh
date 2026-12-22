#!/usr/bin/env bash
# ============================================================
#  diag.sh —— 从 Gradle 长日志里摘出"真正的错误行"
#  用法: bash scripts/diag.sh /tmp/build.log
#  背景: Gradle 失败时最后刷几百行内部堆栈，真因往往在中间，
#        用这个脚本直接把关键行捞出来，省得翻屏
# ============================================================
LOG="${1:-/tmp/build.log}"
[ -f "$LOG" ] || { echo "找不到日志文件: $LOG"; exit 0; }

echo "----- ① 所有以 * What went wrong 开头的上下文 -----"
grep -n -A 12 "What went wrong" "$LOG" | head -60 || true

echo
echo "----- ② 常见致命关键词命中行 -----"
grep -n -E "FAILURE:|Could not (find|resolve|determine)|Execution failed for|error:|Error:|AAPT|aapt2|resource (linked|entry)|duplicate|Manifest merger|Unsupported class|incompatible|Could not load|No such file|Unresolved reference|cannot find symbol" \
  "$LOG" | head -40 || true

echo
echo "----- ③ 最可能的根因（首个 Execution failed / error: 附近）-----"
LINE=$(grep -n -m1 -E "Execution failed for|error:|AAPT2" "$LOG" | cut -d: -f1)
if [ -n "$LINE" ]; then
  S=$(( LINE > 6 ? LINE - 6 : 1))
  sed -n "${S},$((LINE + 14))p" "$LOG"
else
  echo "（未匹配到典型错误行，请查看完整日志）"
fi

echo
echo "----- ④ 日志尾部 25 行 -----"
tail -25 "$LOG"
