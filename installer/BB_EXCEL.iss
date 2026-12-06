; BB Excel per-user Windows installer.
; Values are supplied by scripts\build_windows.ps1 or the GitHub release workflow.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

#ifndef SourceDir
  #error "SourceDir must point to the staged BB_EXCEL release folder."
#endif

#ifndef OutputDir
  #define OutputDir "..\dist"
#endif

#define AppName "BB Excel"
#define AppPublisher "Sri Laxmi Gayatri Traders"
#define AppExeName "BB_EXCEL.exe"

[Setup]
AppId={{F0D44EAC-8DF4-4794-97AF-8E80C64D8C69}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={localappdata}\Programs\BB Excel
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutputDir}
OutputBaseFilename=BB_EXCEL.Setup.{#AppVersion}
SetupIconFile={#SourceDir}\app.ico
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName={#AppName}

[InstallDelete]
; Remove the previous version's program files before copying the new ones, so old frontend
; bundles and Python modules cannot linger next to the new build. Only regenerated program
; files are listed: business data and settings live in %LOCALAPPDATA%\BB_EXL, not here, and
; {app}\pgsql is kept for older installs that still use the bundled PostgreSQL.
Type: filesandordirs; Name: "{app}\frontend\dist"
Type: filesandordirs; Name: "{app}\_internal"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Run]
Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Description: "Launch {#AppName}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[Code]
// BB Excel keeps a windowless background server (BB_EXCEL.exe --serve) running after its
// window closes, so its files in {app} stay locked. Without stopping it first, an upgrade
// fails with "DeleteFile failed; code 5. Access is denied." on BB_EXCEL.exe.
// Stopping it is safe for business data: that lives in %LOCALAPPDATA%\BB_EXL (SQLite), which
// survives a stopped process, and BB Excel's own --stop command ends the server the same way.

procedure StopRunningBBExcel(const AppDir: String);
var
  ResultCode: Integer;
  Cli, PsDir, PsCommand: String;
begin
  // 1. Ask the installed version to stop its own background server (uses its PID file).
  Cli := AddBackslash(AppDir) + 'BB_EXCEL-cli.exe';
  if FileExists(Cli) then
    Exec(Cli, '--stop', AppDir, SW_HIDE, ewWaitUntilTerminated, ResultCode);

  // 2. Fallback: end any BB_EXCEL process still running from this install folder only.
  //    Copies of BB Excel elsewhere (for example an extracted ZIP) are left alone.
  PsDir := AddBackslash(AppDir);
  StringChangeEx(PsDir, '''', '''''', True);
  PsCommand :=
    '-NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "' +
    'Get-Process -Name BB_EXCEL,BB_EXCEL-cli -ErrorAction SilentlyContinue | ' +
    'Where-Object { $_.Path -and $_.Path.StartsWith(''' + PsDir + ''', [StringComparison]::OrdinalIgnoreCase) } | ' +
    'Stop-Process -Force -ErrorAction SilentlyContinue"';
  Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), PsCommand, '', SW_HIDE,
       ewWaitUntilTerminated, ResultCode);

  // Give Windows a moment to release the file handles.
  Sleep(1500);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopRunningBBExcel(ExpandConstant('{app}'));
  Result := '';
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
    StopRunningBBExcel(ExpandConstant('{app}'));
end;
