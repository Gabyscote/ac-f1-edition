                -- F1E_CMRT_V4 : tag de penalite (+10 s) a cote de ton nom
                if data_to_draw.car_index == 0 then
                    local f1eSec = f1ePenSec()
                    if f1eSec > 0 then
                        local tag = '+' .. f1eSec .. 's'
                        local tsz = ui.measureDWriteText(tag, normal_fontsize * 0.85)
                        local tp = name_text_pos + vec2(math.min(driver_name_size.x, space_for_text) + 6 * LeaderboardScale, 1)
                        ui.drawRectFilled(tp - vec2(3, 1) * LeaderboardScale, tp + tsz + vec2(3, 1) * LeaderboardScale, rgbm(0.85, 0.1, 0.1, 1), 2 * LeaderboardScale)
                        ui.dwriteDrawText(tag, normal_fontsize * 0.85, tp, colors.WHITE)
                    end
                end
