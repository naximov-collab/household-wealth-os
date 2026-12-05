@echo off
setlocal
cd /d "%~dp0.."
title Wealth OS - Scout brief
echo Scout retirement brief. The screen shows each name as it is measured.
echo A hidden nightly run stays quiet. This window plays the loop.
echo.
node scripts\scout-brief.mjs %*
echo.
echo Exit %ERRORLEVEL%
pause
exit /b %ERRORLEVEL%
