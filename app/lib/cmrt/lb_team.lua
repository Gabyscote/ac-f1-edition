            -- F1E_CMRT_V4 : barre a la couleur de l'ecurie, coequipier surligne
            do
                local g = F1E.grid[data_to_draw.car_index]
                if g and g.color then
                    ui.drawRectFilled(line_tl, line_tl + vec2(3 * LeaderboardScale, line_height), g.color)
                    if f1eIsMate(data_to_draw.car_index) then
                        ui.drawRectFilled(line_tl + vec2(3 * LeaderboardScale, 0), line_tl + vec2(board_width, line_height), rgbm(g.color.r, g.color.g, g.color.b, 0.3))
                    end
                end
            end
