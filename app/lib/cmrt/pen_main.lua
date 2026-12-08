    local penalty_time = RareData.timePenalty[my_car.index] or 0
    -- F1E_CMRT_V5 : penalites AC F1 Edition (course : 3 infractions tolerees, puis +10 s ; essais/qualifs : tour supprime)
    local f1eShown = false
    -- F1E_CMRT_V14 : message ponctuel (contact, sortie de piste, pneus) affiche 5 s
    local f1eMsgOn = false
    do
        local m = focused == 0 and ac.load and ac.load('gabyStrat.msg')
        if type(m) == 'string' then
            local mid, mtxt = m:match('^(%d+)|(.*)$')
            mid = tonumber(mid)
            if mid and mid ~= F1E_PEN_LASTMSG then
                if F1E_PEN_LASTMSG ~= nil then F1E_PEN_MSGAT = Time; F1E_PEN_MSGTXT = mtxt; on_show_animation_start = Time end
                F1E_PEN_LASTMSG = mid
            end
        end
        f1eMsgOn = F1E_PEN_MSGAT ~= nil and Time - F1E_PEN_MSGAT < 5
    end
    local f1e = ac.load and ac.load('gabyStrat.pen')
    if focused == 0 and type(f1e) == 'string' and f1e ~= '' then
        local inf, sec = f1e:match('^(%d+)|(%d+)')
        inf, sec = tonumber(inf) or 0, tonumber(sec) or 0
        if inf > 0 and not f1eMsgOn then
            f1eShown = true
            players.play_intro_anim_setup(app_center, app_size, on_show_animation_start, is_showing)
            local warn = inf % 4
            ui.drawRectFilled(vec2(0, 0), app_size, sec > 0 and rgbm(0.8, 0.1, 0.1, 0.88) or rgbm(0.85, 0.55, 0.05, 0.88), 4 * scale)
            local text = sec > 0 and ('PÉNALITÉ +' .. sec .. ' s' .. (warn > 0 and ('  ·  ' .. warn .. '/3') or '')) or ('LIMITES DE PISTE  ' .. warn .. '/3')
            if settings.fonts and settings.fonts.archivo_bold then ui.pushDWriteFont(settings.fonts.archivo_bold) end
            ui.dwriteDrawTextClipped(text, 17 * scale, vec2(0, 0), app_size, ui.Alignment.Center, ui.Alignment.Center, false, colors.WHITE)
            if settings.fonts and settings.fonts.archivo_bold then ui.popDWriteFont() end
            players.play_intro_anim(app_center, app_size, on_show_animation_start, scale)
        end
        penalty_time = 0
    end
    if f1eMsgOn and not f1eShown then
        f1eShown = true
        players.play_intro_anim_setup(app_center, app_size, on_show_animation_start, is_showing)
        ui.drawRectFilled(vec2(0, 0), app_size, rgbm(0.8, 0.1, 0.1, 0.9), 4 * scale)
        if settings.fonts and settings.fonts.archivo_bold then ui.pushDWriteFont(settings.fonts.archivo_bold) end
        ui.dwriteDrawTextClipped(F1E_PEN_MSGTXT or '', 17 * scale, vec2(0, 0), app_size, ui.Alignment.Center, ui.Alignment.Center, false, colors.WHITE)
        if settings.fonts and settings.fonts.archivo_bold then ui.popDWriteFont() end
        players.play_intro_anim(app_center, app_size, on_show_animation_start, scale)
    end
    -- essais / qualifs : « TOUR SUPPRIMÉ » pendant 5 s quand ton tour est invalide (limites de piste)
    local del = focused == 0 and ac.load and tonumber(ac.load('gabyStrat.del') or 0) or 0
    if del ~= (F1E_PEN_LASTDEL or 0) then
        if F1E_PEN_LASTDEL ~= nil and del > 0 then F1E_PEN_DELAT = Time; on_show_animation_start = Time end
        F1E_PEN_LASTDEL = del
    end
    if not f1eShown and F1E_PEN_DELAT and Time - F1E_PEN_DELAT < 5 then
        f1eShown = true
        players.play_intro_anim_setup(app_center, app_size, on_show_animation_start, is_showing)
        ui.drawRectFilled(vec2(0, 0), app_size, rgbm(0.85, 0.55, 0.05, 0.88), 4 * scale)
        if settings.fonts and settings.fonts.archivo_bold then ui.pushDWriteFont(settings.fonts.archivo_bold) end
        ui.dwriteDrawTextClipped('TOUR SUPPRIMÉ · LIMITES DE PISTE', 15 * scale, vec2(0, 0), app_size, ui.Alignment.Center, ui.Alignment.Center, false, colors.WHITE)
        if settings.fonts and settings.fonts.archivo_bold then ui.popDWriteFont() end
        players.play_intro_anim(app_center, app_size, on_show_animation_start, scale)
    end
