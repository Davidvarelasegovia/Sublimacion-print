Add-Type -AssemblyName System.Drawing

$nombreImpresora = "EPSON L120 Series"

$ajustes = New-Object System.Drawing.Printing.PrinterSettings
$ajustes.PrinterName = $nombreImpresora
if (-not $ajustes.IsValid) {
    Write-Output "ERROR: no se encontro la impresora '$nombreImpresora'"
    exit 1
}

$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings = $ajustes

# Papel Carta (Letter)
$carta = $ajustes.PaperSizes | Where-Object { $_.PaperName -match 'Letter|Carta|US Letter' } | Select-Object -First 1
if ($carta) { $doc.DefaultPageSettings.PaperSize = $carta }
$doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)

$doc.Add_PrintPage({
    param($sender, $e)
    $g = $e.Graphics
    $g.PageUnit = [System.Drawing.GraphicsUnit]::Display
    $g.Clear([System.Drawing.Color]::White)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias

    # Convertir mm a centésimas de pulgada (para el Graphics GDI+)
    $U = { param($mm) [double]$mm * 100.0 / 25.4 }

    # Medidas exactas usadas por la app en cm, luego a centésimas
    $x = & $U 5       # margen 0.5 cm
    $y = & $U 5
    $ancho = & $U 205.9  # 20.59 cm (ancho Carta - 2*0.5)
    $alto = & $U 269.4   # 26.94 cm (alto Carta - 2*0.5)

    $lapizNegro = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, (& $U 0.4))
    $g.DrawRectangle($lapizNegro, [single]$x, [single]$y, [single]$ancho, [single]$alto)
    Write-Output "Rectángulo impreso: " + [single]$ancho + " x " + [single]$alto + " cc"

    # Cuadrado de referencia 10x10 cm
    $rx = & $U 25
    $ry = & $U 45
    $lado = & $U 100
    $lapizAzul = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(0, 120, 210), (& $U 0.4))
    $g.DrawRectangle($lapizAzul, [single]$rx, [single]$ry, [single]$lado, [single]$lado)
    Write-Output "Cuadrado referencia: " + [single]$lado + " cc"

    # Texto
    $negro = [System.Drawing.Brushes]::Black
    $azul = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(0, 100, 180))
    $f1 = New-Object System.Drawing.Font('Arial', 20, [System.Drawing.FontStyle]::Bold)
    $f2 = New-Object System.Drawing.Font('Arial', 12)
    $f3 = New-Object System.Drawing.Font('Arial', 11, [System.Drawing.FontStyle]::Italic)

    $g.DrawString('Sublimación-print', $f1, $negro,
        [single](& $U 15), [single](& $U 12))
    $g.DrawString('Rectángulo exacto: 20,59 × 26,94 cm', $f2, $negro,
        [single](& $U 15), [single](& $U 22))
    $g.DrawString('Margen: 0.5 cm en los 4 lados', $f2, $negro,
        [single](& $U 15), [single](& $U 28))
    $g.DrawString('Cuadro azul: 10 × 10 cm', $f2, $azul,
        [single](& $U 25), [single](& $U 40))
    $g.DrawString('Impreso al 100%', $f3, $negro,
        [single](& $U 15), [single](& $U 70))
    $g.DrawString('Si mide distinto, revisa escala 100% en propiedades', $f3, $negro,
        [single](& $U 15), [single](& $U 255))
})

Write-Output "Enviando prueba a $nombreImpresora..."
$doc.Print()
Write-Output "Enviada. Verifica con regla: 20.59 × 26.94 cm y cuadro azul 10 × 10 cm."
Write-Output "Si mide distinto, revisa que en propiedades de impresión la ESCALA sea 100%."