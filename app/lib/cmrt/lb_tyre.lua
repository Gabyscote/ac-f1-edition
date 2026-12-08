            if F1E_TYRES and session.type ~= ac.SessionType.Hotlap then
                -- F1E_CMRT : pneu facon F1 TV (anneau de couleur)
                local ti = data_to_draw.car_index
                local letter, tcol = f1eTyre(ti)
                local r = normal_fontsize * 0.78
                local tire_pos = lap_text_tl + vec2(-text_pad.x * 3 - longest_compound_shortname, 0)
                local cc = vec2(tire_pos.x + r, line_tl.y + line_height / 2)
                ui.drawCircleFilled(cc, r, rgbm(0.04, 0.04, 0.05, 1), 28)
                ui.drawCircle(cc, r - 1.2 * LeaderboardScale, tcol, 28, 2.4 * LeaderboardScale)
                ui.dwriteDrawTextClipped(letter, normal_fontsize * (#letter > 1 and 0.6 or 0.85), cc - vec2(r, r) + vec2(0, 0.5 * LeaderboardScale), cc + vec2(r, r), ui.Alignment.Center, ui.Alignment.Center, false, tcol)
            elseif Leaderboard_ShowTyres then
