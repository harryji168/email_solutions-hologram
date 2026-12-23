# Task for the local Claude session on this Windows PC: two-monitor corner 3D (Display 4 and Display 5)

Paste everything below into a Claude Code session running on this PC (not as administrator).

---

I have a web page that draws Taipei 101 across two monitors placed as an **outward 90° corner**: the two monitors stand back to back, screens facing out, and the corner edge points at the viewer, like the Nanjing corner billboard. Each monitor shows only its own face of the corner, so the two pictures look different on purpose. They join into one scene only when viewed from in front of the corner.

Page: https://harryji168.github.io/email_solutions-hologram/corner/

The link takes settings, so no clicking is needed:
`?side=L|R` (which face), `w` (lit screen width in mm), `b` (screen bottom edge height above the desk, mm), `g` (gap from the screen edge to the corner, mm), `ey` (viewer eye height above the desk, mm), `ez` (viewer eye distance from the corner, mm), `go=1` (start at once).
Example: `https://harryji168.github.io/email_solutions-hologram/corner/?side=L&w=531&b=100&g=20&ey=450&ez=850&go=1`

In the running page: mouse drag = slide the picture, mouse wheel = zoom, arrow keys = nudge (Shift = bigger steps), + / - = zoom, double-click = settings page. Adjustments are saved per side in localStorage.

## Steps

1. **List the monitors.** In PowerShell, run this first so the numbers match real pixels:
   ```powershell
   Add-Type -AssemblyName System.Windows.Forms
   Add-Type 'using System.Runtime.InteropServices; public class D { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
   [D]::SetProcessDPIAware() | Out-Null
   [System.Windows.Forms.Screen]::AllScreens | Select-Object DeviceName, Primary, Bounds | Format-Table -AutoSize
   ```
   Work out which entries are Display 4 and Display 5. The DeviceName number (`\\.\DISPLAY4`) usually matches the number in Windows Settings › Display, but check: open Settings › System › Display and press **Identify**, and ask me if it's unclear. Note each monitor's Bounds (X, Y, Width, Height).

2. **Ask me** (the user) how the two monitors physically stand:
   - Are they back to back at an outward 90° corner, side by side and flat, or something else?
   - Standing in front of the corner, which one is on the **left** and which on the **right**?
   - The lit screen width of each, in mm (or the size in inches: 22" ≈ 477, 24" ≈ 531, 27" ≈ 598, 32" ≈ 708 mm for 16:9).
   - Roughly how high the bottom of the screens is above the desk, and where I stand (eye height, distance from the corner).

3. **Open the page on each monitor full screen.** Use a separate Chrome profile per window so both can run kiosk mode at once. Replace X,Y,W,H with that monitor's Bounds and fill in the measured numbers:
   ```powershell
   $chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
   $u = 'https://harryji168.github.io/email_solutions-hologram/corner/'
   Start-Process $chrome "--user-data-dir=$env:TEMP\cornerL --window-position=X,Y --window-size=W,H --kiosk `"$u`?side=L&w=531&b=100&g=20&ey=450&ez=850&go=1`""
   Start-Process $chrome "--user-data-dir=$env:TEMP\cornerR --window-position=X,Y --window-size=W,H --kiosk `"$u`?side=R&w=531&b=100&g=20&ey=450&ez=850&go=1`""
   ```
   `side=L` goes to the monitor on my left, `side=R` to the one on my right. To close a kiosk window, focus it and press Alt+F4.

4. **Screenshot each monitor separately** into Pictures:
   ```powershell
   Add-Type -AssemblyName System.Windows.Forms, System.Drawing
   Add-Type 'using System.Runtime.InteropServices; public class D2 { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
   [D2]::SetProcessDPIAware() | Out-Null
   foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
     $b = $s.Bounds; $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
     $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
     $name = ($s.DeviceName -replace '\W', ''); $bmp.Save("$env:USERPROFILE\Pictures\corner_$name.png"); $g.Dispose(); $bmp.Dispose()
   }
   Get-ChildItem "$env:USERPROFILE\Pictures\corner_*.png"
   ```
   Look at the DISPLAY4 and DISPLAY5 shots. Check that:
   - each shows the right face: the left screen has Taipei 101 and the gold-edged stand at its **right** edge, and the right screen has them at its **left** edge;
   - the tower and the stand meet at the inner edges at the same height on both screens (compare the y pixel where the stand's gold edge and the tower base touch the inner edge, scaled to mm by each monitor's width);
   - nothing is cut off badly.

5. **If they don't line up**, fix the link numbers instead of dragging: change `b` (moves the whole picture up or down), `g`, or `w` (each screen's own size), and `ey`/`ez` to where I really stand. Then close both kiosk windows, reopen them, and screenshot again. Repeat until the two inner edges match. Then ask me to stand at the viewing spot and say whether it looks like it sticks out of the corner.

6. **If the monitors are side by side and flat** (not a corner), tell me. This page is only for an outward corner. Report that a flat side-by-side version is needed, so the cloud session can build it.

7. **Report back** with: the monitor list from step 1, how they physically stand, the final two links used, the two screenshot file paths, and what still looks wrong. I'll pass the report and the screenshots to the cloud session that builds the page.
