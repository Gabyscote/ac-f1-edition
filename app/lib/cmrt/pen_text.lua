-- F1E_CMRT_V20 : texte toujours lisible en entier : un peu reduit s'il deborde, puis il glisse (depuis « since », avec une pause a chaque bout)
local function f1eTexte(text, size, app_size, scale, since)
    if settings.fonts and settings.fonts.archivo_bold then ui.pushDWriteFont(settings.fonts.archivo_bold) end
    local pad = 10 * scale
    local room = app_size.x - pad * 2
    local w = ui.measureDWriteText(text, size).x
    if w > room then
        size = math.max(13 * scale, size * room / w)
        w = ui.measureDWriteText(text, size).x
    end
    if w <= room + 1 then
        ui.dwriteDrawTextClipped(text, size, vec2(0, 0), app_size, ui.Alignment.Center, ui.Alignment.Center, false, colors.WHITE)
    else
        local over = w - room
        local go = math.min(2.5, over / (40 * scale)) -- un message reste 5 s : 1 s a l'arret, 2,5 s au plus pour glisser, puis la fin reste affichee
        local t = math.max(0, Time - (since or 0)) % (2 * (go + 1.5))
        local k = t < go + 1.5 and math.min(1, math.max(0, t - 1) / go) or 1 - math.min(1, math.max(0, t - go - 2.5) / go)
        ui.pushClipRect(vec2(pad, 0), vec2(app_size.x - pad, app_size.y))
        ui.dwriteDrawText(text, size, vec2(pad - over * k, (app_size.y - ui.measureDWriteText(text, size).y) / 2), colors.WHITE)
        ui.popClipRect()
    end
    if settings.fonts and settings.fonts.archivo_bold then ui.popDWriteFont() end
end

