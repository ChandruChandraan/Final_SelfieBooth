@echo off
cd C:\Users\Elpro\Downloads\SelfieBooth
ss

start cmd /k npm run dev -- --host

timeout /t 8

for /f "tokens=2 delims=:" %%f in ('ipconfig ^| findstr "IPv4"') do (
set ip=%%f
)

set ip=%ip:~1%

start chrome --app=https://%ip%:5173 --start-fullscreen