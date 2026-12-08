    -- F1E_CMRT_V6 : mode placement (fenetre « CMRT Settings » ouverte) : cadre visible pour deplacer le widget
    -- clic droit sur le widget = verrouiller / deverrouiller son emplacement (verrou CMRT)
    if F1E_SETTINGS_SEEN and Time - F1E_SETTINGS_SEEN < 0.6 and not f1eShown and penalty_time <= 0 then
        local pinned = false
        pcall(function() local w = settings.get_window_and_name((APPNAMES and APPNAMES.penalty) or 'penalty'); if w then pinned = w:pinned() end end)
        ui.drawRectFilled(vec2(0, 0), app_size, rgbm(0.08, 0.08, 0.1, 0.8), 4 * scale)
        ui.drawRect(vec2(1, 1), app_size - vec2(1, 1), pinned and rgbm(0.9, 0.2, 0.2, 0.8) or rgbm(1, 1, 1, 0.55), 4 * scale, nil, 2)
        if settings.fonts and settings.fonts.archivo_bold then ui.pushDWriteFont(settings.fonts.archivo_bold) end
        ui.dwriteDrawTextClipped(pinned and 'PÉNALITÉS · VERROUILLÉ' or 'PÉNALITÉS · déplace-moi', 15 * scale, vec2(0, 4 * scale), vec2(app_size.x, app_size.y * 0.6), ui.Alignment.Center, ui.Alignment.Center, false, colors.WHITE)
        if settings.fonts and settings.fonts.archivo_bold then ui.popDWriteFont() end
        ui.dwriteDrawTextClipped(pinned and 'clic droit pour déverrouiller' or 'clic droit pour verrouiller', 11 * scale, vec2(0, app_size.y * 0.55), vec2(app_size.x, app_size.y - 4 * scale), ui.Alignment.Center, ui.Alignment.Center, false, rgbm(1, 1, 1, 0.7))
    end
