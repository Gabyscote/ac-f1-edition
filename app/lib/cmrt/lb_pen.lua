                -- F1E_CMRT_V20 : penalites (toi et les IA) dans leur colonne, entre le nom et le pneu
                if F1E.pens[data_to_draw.car_index] then
                    local tag = f1ePenTexte(F1E.pens[data_to_draw.car_index])
                    local tl = vec2(name_text_pos.x + space_for_text + 8 * LeaderboardScale, line_tl.y + 6 * LeaderboardScale)
                    local br = vec2(tl.x + F1E.penW - 8 * LeaderboardScale, line_tl.y + line_height - 6 * LeaderboardScale)
                    ui.drawRectFilled(tl, br, rgbm(0.85, 0.1, 0.1, 1), 2 * LeaderboardScale)
                    ui.dwriteDrawTextClipped(tag, normal_fontsize * 0.85, tl, br, ui.Alignment.Center, ui.Alignment.Center, false, colors.WHITE)
                end
