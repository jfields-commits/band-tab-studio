Tabulous Preview for Windows 10/11

Extract all files, then open Install Tabulous.cmd. This creates a desktop
shortcut and starts the preview. The launcher checks for Node.js 24 or newer
with npm and prepares a private, checksum-verified Node.js copy if needed.
Windows curl and tar are required. No system PATH changes are made.
To update the launcher, close the old console and run Install Tabulous.cmd
from the newly extracted folder. This preserves the local song folder.

The first build needs internet. Leave the console open while testing.
Open http://127.0.0.1:18888 if your default browser doesn't open.
Sign in with any name and jam123. Try the example song or import a tab.
Local songs stay in %LOCALAPPDATA%\TabulousPreview\songs.
The preview uses local storage and simulated Picky responses.

While running, the launcher downloads and builds new code from
github.com/jfields-commits/band-tab-studio main every time it sees a
new revision. Only use it while you trust this repository and its writers.
It checks every two minutes. Save edits before clicking Reload.
Later hides the prompt for 15 minutes. Refreshing also loads a ready build.
The console shows the active GitHub revision. Nothing deploys to Netlify.
Close the console to stop. Remove the shortcut to uninstall and keep songs.
