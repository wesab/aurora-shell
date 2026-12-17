' Aurora Shell launcher: starts the local controller (using bundled node.exe) and opens the panel as an Edge app window.
Option Explicit
Dim sh, fso, base, url, nodeExe, edge, edgeProfile, edgeArgs
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
base = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://127.0.0.1:17890/"

nodeExe = base & "\node\node.exe"
If Not fso.FileExists(nodeExe) Then nodeExe = "node"

' start server hidden; if the port is already taken the second instance exits quietly
sh.Run "cmd /c cd /d """ & base & """ && """ & nodeExe & """ server.js", 0, False
WScript.Sleep 1500

edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
edgeProfile = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\AuroraShell\edge-profile"
If fso.FileExists(edge) Then
  edgeArgs = "--app=" & url & " --window-size=1280,860 --user-data-dir=""" & edgeProfile & """"
  sh.Run """" & edge & """ " & edgeArgs, 1, False
Else
  sh.Run """" & url & """", 1, False
End If
