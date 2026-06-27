fx_version 'cerulean'
game 'gta5'

author 'Raven Whitelist'
description 'API Endpoint for Raven Whitelist Bot'
version '1.0.0'

server_scripts {
    '@mysql-async/lib/MySQL.lua', -- สำหรับติดต่อ DB โดยตรงกรณีออฟไลน์
    'server.lua'
}
