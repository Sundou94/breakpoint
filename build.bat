@echo off
rem Builds breakpoint.jar with the JDK only (no Gradle, no network).
cd /d "%~dp0"
javac --release 11 -encoding UTF-8 -d out\classes src\main\java\breakpoint\*.java || goto :end
xcopy /e /i /y /q src\main\resources\web out\classes\web >nul
xcopy /e /i /y /q src\main\java out\classes\source\src\main\java >nul
xcopy /e /i /y /q src\main\resources out\classes\source\src\main\resources >nul
copy /y README.md out\classes\source\ >nul
copy /y build.gradle out\classes\source\ >nul
copy /y settings.gradle out\classes\source\ >nul
copy /y server.log out\classes\source\ >nul
jar --create --file breakpoint.jar --main-class breakpoint.Main -C out\classes .
echo breakpoint.jar is ready
:end
pause
