-- F1E_CMRT_V6 : radio de l'ingenieur AC F1 Edition, dans le style du HUD CMRT (fichier ajoute par AC F1 Edition)
local mod = {}
local settings = require('common.settings')
local players = require('common.players')
local colors = settings.colors
local fonts = settings.fonts

local on_show_animation_start = 0
local is_showing = true
local is_paused = false
local seen = 0
local last_seq = nil
local shown_at = -100
local cur_who, cur_text = '', ''
local APPNAME = 'CMRT Radio'
local RED = rgbm(0.88, 0.02, 0.02, 1)

function mod.on_open()
    if is_paused == false then
        on_show_animation_start = Time
        is_showing = true
    end
    is_paused = false
end

function mod.on_close()
    is_paused = ac.getSim().isPaused
    if is_paused == false then is_showing = false end
end

local function a(c, k) return rgbm(c.r, c.g, c.b, (c.mult or 1) * k) end

function mod.main()
    seen = seen + 1
    pcall(ac.store, 'gabyStrat.radioSeen', seen)
    local scale = RadioScale or LeaderboardScale or 1
    local app_size = vec2(300, 124) * scale   -- cadre maxi (fenetre) ; la bulle s'adapte au texte, sur plusieurs lignes
    local app_center = app_size / 2
    local head_h = 22 * scale
    local text_w = app_size.x - 22 * scale
    local box_h = app_size.y

    local raw = ac.load and ac.load('gabyStrat.radio')
    if type(raw) == 'string' and raw ~= '' then
        local seq, who, text = raw:match('^(%d+)|([^|]*)|(.*)$')
        if seq and seq ~= last_seq then
            if last_seq ~= nil or Time - shown_at > 1 then on_show_animation_start = Time end
            last_seq = seq; cur_who = who; cur_text = text; shown_at = Time
        end
    end

    local age = Time - shown_at
    if age < 9 then
        local k = math.min(1, (9 - age) / 0.6)
        ui.pushDWriteFont(fonts.archivo_medium)
        local tsz = ui.measureDWriteText(cur_text, 14 * scale, text_w)
        ui.popDWriteFont()
        box_h = math.min(app_size.y, head_h + tsz.y + 12 * scale)
        local box = vec2(app_size.x, box_h)
        players.play_intro_anim_setup(app_center, app_size, on_show_animation_start, is_showing)
        ui.drawRectFilled(vec2(0, 0), vec2(box.x, head_h), a(colors.DARK_BG or rgbm(0.05, 0.05, 0.07, 1), 0.95 * k))
        ui.drawRectFilled(vec2(0, head_h), box, a(colors.BG or rgbm(0.1, 0.1, 0.12, 1), 0.92 * k))
        ui.drawRectFilled(vec2(0, 0), vec2(4 * scale, box.y), a(RED, k))
        ui.pushDWriteFont(fonts.archivo_bold)
        ui.dwriteDrawText('RADIO', 12 * scale, vec2(12 * scale, 4 * scale), a(RED, k))
        local rsz = ui.measureDWriteText('RADIO', 12 * scale)
        ui.dwriteDrawText(string.upper(cur_who ~= '' and cur_who or 'INGÉNIEUR'), 12 * scale, vec2(18 * scale + rsz.x, 4 * scale), a(colors.WHITE, k))
        ui.popDWriteFont()
        local spk = ac.load and tonumber(ac.load('gabyStrat.radioSpk') or 0) or 0
        if spk > 0 then
            for b = 0, 4 do
                local hb = (3 + math.abs(math.sin(Time * 9 + b * 1.3)) * 9) * scale
                local x = box.x - (46 - b * 8) * scale
                ui.drawRectFilled(vec2(x, head_h / 2 + hb / 2), vec2(x + 5 * scale, head_h / 2 - hb / 2), a(colors.WHITE, 0.85 * k))
            end
        end
        ui.pushDWriteFont(fonts.archivo_medium)
        ui.dwriteDrawTextClipped(cur_text, 14 * scale, vec2(12 * scale, head_h + 5 * scale), vec2(12 * scale + text_w, box.y), ui.Alignment.Start, ui.Alignment.Start, true, a(colors.WHITE, k))
        ui.popDWriteFont()
        players.play_intro_anim(app_center, app_size, on_show_animation_start, scale)
    end

    -- mode placement (fenetre « CMRT Settings » ouverte) : exemple visible pour deplacer le widget
    if age >= 9 and F1E_SETTINGS_SEEN and Time - F1E_SETTINGS_SEEN < 0.6 then
        ui.drawRectFilled(vec2(0, 0), vec2(app_size.x, head_h), colors.DARK_BG or rgbm(0.05, 0.05, 0.07, 1))
        ui.drawRectFilled(vec2(0, head_h), app_size, colors.BG or rgbm(0.1, 0.1, 0.12, 1))
        ui.drawRectFilled(vec2(0, 0), vec2(4 * scale, app_size.y), RED)
        local pinned = false
        pcall(function() local w = settings.get_window_and_name(APPNAME); if w then pinned = w:pinned() end end)
        ui.drawRect(vec2(1, 1), app_size - vec2(1, 1), pinned and rgbm(0.9, 0.2, 0.2, 0.8) or rgbm(1, 1, 1, 0.55), 0, nil, 2)
        ui.pushDWriteFont(fonts.archivo_bold)
        ui.dwriteDrawText('RADIO', 12 * scale, vec2(12 * scale, 4 * scale), RED)
        ui.dwriteDrawText(pinned and 'INGÉNIEUR · VERROUILLÉ' or 'INGÉNIEUR · déplace-moi', 12 * scale, vec2(62 * scale, 4 * scale), colors.WHITE)
        ui.popDWriteFont()
        ui.pushDWriteFont(fonts.archivo_medium)
        ui.dwriteDrawTextClipped('Exemple : P4. Alonso devant à 1,2 s, Button derrière à 0,8 s.', 14 * scale, vec2(12 * scale, head_h + 5 * scale), vec2(12 * scale + text_w, app_size.y - 22 * scale), ui.Alignment.Start, ui.Alignment.Start, true, colors.WHITE)
        ui.dwriteDrawText(pinned and 'clic droit pour déverrouiller' or 'clic droit pour verrouiller', 11 * scale, vec2(12 * scale, app_size.y - 18 * scale), rgbm(1, 1, 1, 0.7))
        ui.popDWriteFont()
    end

    pcall(settings.auto_scale_window, app_size, APPNAME)
    pcall(settings.auto_place_once, app_size, APPNAME)
    pcall(settings.lock_app, app_center, app_size, APPNAME, scale)
end

return mod
