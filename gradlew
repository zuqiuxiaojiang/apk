#!/bin/sh
#
# Gradle start up script for POSIX (generated style, compatible with Gradle 8.x)
#

# Resolve links: $0 may be a link
APP_HOME=$(cd "$(dirname "$0")" && pwd)

CLASSPATH=$APP_HOME/gradle/wrapper/gradle-wrapper.jar
DEFAULT_JVM_OPTS='"-Xmx64m" "-Xms64m"'

# Determine the Java command to use
if [ -n "$JAVA_HOME" ]; then
    JAVACMD="$JAVA_HOME/bin/java"
else
    JAVACMD=java
fi

if [ ! -x "$JAVACMD" ] && ! command -v "$JAVACMD" >/dev/null 2>&1; then
    echo "错误：找不到 java，请先安装 JDK 17 或设置 JAVA_HOME" >&2
    exit 1
fi

# Build classpath
CLASSPATH=$CLASSPATH

# Run the wrapper
exec "$JAVACMD" \
    $DEFAULT_JVM_OPTS \
    -classpath "$CLASSPATH" \
    org.gradle.wrapper.GradleWrapperMain \
    "$@"
