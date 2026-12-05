@echo off
setlocal
cd /d "%~dp0.."
title Wealth OS — Scout scores (now)
echo Running Scout scores now. First night can take 15-25 minutes; later nights are shorter.
echo Log: data\local-persist\scout-scores.log
echo.
node scripts\scout-scores.mjs %*
echo.
echo Exit %ERRORLEVEL%
pause
exit /b %ERRORLEVEL%
