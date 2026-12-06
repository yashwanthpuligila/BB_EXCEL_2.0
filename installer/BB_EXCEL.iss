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
