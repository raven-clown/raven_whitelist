-- ตั้งค่า Secret Token ให้ตรงกับ config.json (fivem.secretToken)
local SECRET_TOKEN = "MY_SECRET_TOKEN"

ESX = nil
TriggerEvent('esx:getSharedObject', function(obj) ESX = obj end)

-- ฟังก์ชันหา Source ของผู้เล่นจาก Discord ID
local function GetPlayerFromDiscordId(discordId)
    local players = GetPlayers()
    for _, src in ipairs(players) do
        local identifiers = GetPlayerIdentifiers(src)
        for _, id in ipairs(identifiers) do
            if string.match(id, "discord:") then
                local dId = string.gsub(id, "discord:", "")
                if dId == discordId then
                    return src
                end
            end
        end
    end
    return nil
end

-- รับ HTTP Request จาก Bot (เช่น http://127.0.0.1:30120/custom-command)
SetHttpHandler(function(req, res)
    if req.method == 'POST' and req.path == '/custom-command' then
        
        -- ตรวจสอบ Secret Token
        local authHeader = req.headers['authorization']
        if authHeader ~= ("Bearer " .. SECRET_TOKEN) then
            res.writeHead(401)
            res.send(json.encode({ error = "Unauthorized: Invalid Secret Token" }))
            return
        end

        -- อ่าน Body
        req.setDataHandler(function(body)
            local success, payload = pcall(json.decode, body)
            
            if not success or not payload then
                res.writeHead(400)
                res.send(json.encode({ error = "Bad Request: Invalid JSON" }))
                return
            end

            local action = payload.action
            local data = payload.data

            if action == 'kick_player' then
                local discordId = data.discord_id
                local reason = data.reason
                
                -- หา player id จาก discord id แล้วเตะ
                local targetSrc = GetPlayerFromDiscordId(discordId)
                if targetSrc then
                    DropPlayer(targetSrc, reason)
                end
                
                res.writeHead(200)
                res.send(json.encode({ success = true, message = "Player kicked if online" }))

            elseif action == 'custom_setjob' then
                local discordId = data.discord_id
                local jobName = data.job_name
                local grade = data.grade
                
                -- หา player id เพื่อ setjob
                local targetSrc = GetPlayerFromDiscordId(discordId)
                if targetSrc and ESX then
                    local xPlayer = ESX.GetPlayerFromId(targetSrc)
                    if xPlayer then
                        xPlayer.setJob(jobName, tonumber(grade))
                    end
                else
                    -- ถ้าผู้เล่นไม่ออนไลน์ ให้อัพเดท Database โดยตรง (ตัวอย่าง ESX)
                    MySQL.Async.execute('UPDATE users SET job = @job, job_grade = @grade WHERE discord_id = @discord_id', {
                        ['@job'] = jobName,
                        ['@grade'] = tonumber(grade),
                        ['@discord_id'] = discordId
                    })
                end

                res.writeHead(200)
                res.send(json.encode({ success = true, message = "Job updated" }))
                
            else
                res.writeHead(404)
                res.send(json.encode({ error = "Action not found" }))
            end
        end)
    else
        res.writeHead(404)
        res.send("Not Found")
    end
end)
