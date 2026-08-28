param(
  [string]$OutputDirectory = (Join-Path $PSScriptRoot "..\assets")
)

Add-Type -AssemblyName System.Drawing

$resolvedOutput = [System.IO.Path]::GetFullPath($OutputDirectory)
[System.IO.Directory]::CreateDirectory($resolvedOutput) | Out-Null

foreach ($size in @(16, 32, 48, 128)) {
  $bitmap = New-Object System.Drawing.Bitmap($size, $size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.Color]::Transparent)

  $bounds = New-Object System.Drawing.RectangleF(0, 0, $size, $size)
  $topColor = [System.Drawing.ColorTranslator]::FromHtml("#D8E9FF")
  $bottomColor = [System.Drawing.ColorTranslator]::FromHtml("#6FA9DE")
  $gradient = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $bounds,
    $topColor,
    $bottomColor,
    55
  )

  $radius = [Math]::Max(3, [Math]::Round($size * 0.24))
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $diameter = $radius * 2
  $path.AddArc(1, 1, $diameter, $diameter, 180, 90)
  $path.AddArc($size - $diameter - 1, 1, $diameter, $diameter, 270, 90)
  $path.AddArc($size - $diameter - 1, $size - $diameter - 1, $diameter, $diameter, 0, 90)
  $path.AddArc(1, $size - $diameter - 1, $diameter, $diameter, 90, 90)
  $path.CloseFigure()
  $graphics.FillPath($gradient, $path)

  $penWidth = [Math]::Max(1.4, $size * 0.075)
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(242, 255, 255, 255), $penWidth)
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round

  $left = $size * 0.28
  $top = $size * 0.30
  $right = $size * 0.72
  $bottom = $size * 0.70
  $graphics.DrawArc($pen, $left, $top, $right - $left, $bottom - $top, 48, 264)
  $graphics.DrawLine($pen, $size * 0.36, $size * 0.64, $size * 0.26, $size * 0.75)
  $graphics.DrawLine($pen, $size * 0.26, $size * 0.75, $size * 0.43, $size * 0.70)

  $outputPath = Join-Path $resolvedOutput "icon-$size.png"
  $bitmap.Save($outputPath, [System.Drawing.Imaging.ImageFormat]::Png)

  $pen.Dispose()
  $path.Dispose()
  $gradient.Dispose()
  $graphics.Dispose()
  $bitmap.Dispose()
}

Write-Output "Generated extension icons in $resolvedOutput"
