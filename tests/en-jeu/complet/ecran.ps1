param([string]$out)
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$r=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $b=New-Object Drawing.Bitmap $r.Width,$r.Height; $g=[Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location,[Drawing.Point]::Empty,$r.Size)
$s=New-Object Drawing.Bitmap $b,1280,([int](1280*$r.Height/$r.Width)); $s.Save($out,[Drawing.Imaging.ImageFormat]::Jpeg)
