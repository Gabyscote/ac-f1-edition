    -- F1E_CMRT_V6 : mode placement (fenetre « CMRT Settings » ouverte) : cadre visible pour deplacer le widget
    -- clic droit sur le widget = verrouiller / deverrouiller son emplacement (verrou CMRT)
    local placing = F1E_SETTINGS_SEEN and Time - F1E_SETTINGS_SEEN < 0.6
    -- au debut du placement : cachee sous le menu au volant, la fenetre ne recevait jamais la souris ; elle passe a cote
    if placing and not F1E_PEN_PLACING then
        pcall(function()
            local w = settings.get_window_and_name(APPNAMES.penalty)
            local menu = settings.get_window_and_name(APPNAMES.f1menu)
            if not w or not menu then return end
            local k, p, m = ac.getUI().uiScale, w:position(), menu:position()
            local pw, mw, mh = app_size.x * k, 340 * (LeaderboardScale or 1) * k, 420 * (LeaderboardScale or 1) * k
            local cx, cy = p.x + pw / 2, p.y + (app_size.y / 2 + 22) * k
            if cx > m.x and cx < m.x + mw and cy > m.y and cy < m.y + mh then
                w:move(vec2(m.x - pw - 10 >= 0 and m.x - pw - 10 or m.x + mw + 10, p.y))
            end
        end)
    end
    F1E_PEN_PLACING = placing
    if placing and not f1eShown and penalty_time <= 0 then
        local pinned = false
        pcall(function() local w = settings.get_window_and_name((APPNAMES and APPNAMES.penalty) or 'penalty'); if w then pinned = w:pinned() end end)
        ui.drawRectFilled(vec2(0, 0), app_size, rgbm(0.08, 0.08, 0.1, 0.8), 4 * scale)
        ui.drawRect(vec2(1, 1), app_size - vec2(1, 1), pinned and rgbm(0.9, 0.2, 0.2, 0.8) or rgbm(1, 1, 1, 0.55), 4 * scale, nil, 2)
        if settings.fonts and settings.fonts.archivo_bold then ui.pushDWriteFont(settings.fonts.archivo_bold) end
        ui.dwriteDrawTextClipped(pinned and 'PÉNALITÉS · VERROUILLÉ' or 'PÉNALITÉS · déplace-moi', 15 * scale, vec2(0, 4 * scale), vec2(app_size.x, app_size.y * 0.6), ui.Alignment.Center, ui.Alignment.Center, false, colors.WHITE)
        if settings.fonts and settings.fonts.archivo_bold then ui.popDWriteFont() end
        ui.dwriteDrawTextClipped(pinned and 'clic droit pour déverrouiller' or 'clic droit pour verrouiller', 11 * scale, vec2(0, app_size.y * 0.55), vec2(app_size.x, app_size.y - 4 * scale), ui.Alignment.Center, ui.Alignment.Center, false, rgbm(1, 1, 1, 0.7))
    end
