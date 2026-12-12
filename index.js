const dns = require('dns');
dns.setDefaultResultOrder('ipv4first');

const express = require('express');
const mineflayer = require('mineflayer');
const TelegramBot = require('node-telegram-bot-api');

const TG_TOKEN = process.env.TG_TOKEN;
const MC_HOST = process.env.MC_HOST;
const MC_PORT = parseInt(process.env.MC_PORT || '25565', 10);
const MC_USERNAME = process.env.MC_USERNAME || 'Bot';
const MC_VERSION = process.env.MC_VERSION || '1.21.1';
const MC_PASSWORD = process.env.MC_PASSWORD; 
const PORT = process.env.PORT || 10000;

const bot = new TelegramBot(TG_TOKEN, { polling: { interval: 300, autoStart: true, params: { timeout: 10 } } });
let mcBot = null;
let commandInterval = null;
let reconnectTimeout = null;

const app = express();
app.get('/', (req, res) => res.send('Bot is alive'));
app.listen(PORT, () => console.log(`Health check on port ${PORT}`));

function connectMC() {
  if (mcBot) return;
  console.log('Подключаюсь к Minecraft...');
  mcBot = mineflayer.createBot({
    host: MC_HOST,
    port: MC_PORT,
    username: MC_USERNAME,
    version: MC_VERSION,
    auth: 'offline',
    fakeHost: 'go.ghostworld.pw',
    hideErrors: true
  });

  mcBot.on('spawn', () => {
    console.log('✅ Бот зашёл на сервер. Пытаюсь авторизоваться...');
    if (process.env.TG_CHAT_ID) {
      bot.sendMessage(process.env.TG_CHAT_ID, '✅ Бот зашёл на сервер.');
    }
    
    // --- ВОТ ТУТ БОТ ПИШЕТ /LOGIN ---
    if (MC_PASSWORD) {
      setTimeout(() => {
        mcBot.chat(`/login ${MC_PASSWORD}`);
        console.log('Отправлена команда /login');
      }, 2000); // Ждем 2 секунды и пишем пароль
    }
  });

  mcBot.on('kicked', (reason) => {
    console.log('❌ Бота выгнали с сервера. Причина:', JSON.stringify(reason));
  });

  mcBot.on('message', (jsonMsg) => {
    console.log('💬 Чат сервера:', jsonMsg.toString());
  });

  mcBot.on('end', (reason) => {
    console.log('Бот отключился. Причина:', reason);
    mcBot = null;
    stopAutoCommands();
    if (!reconnectTimeout) {
      reconnectTimeout = setTimeout(() => {
        reconnectTimeout = null;
        connectMC();
      }, 300000); // 5 минут
    }
  });

  mcBot.on('error', (err) => console.log('Ошибка сети Minecraft:', err.message));
}

function startAutoCommands(commands, intervalSec) {
  stopAutoCommands();
  commandInterval = setInterval(() => {
    if (mcBot && mcBot.entity) {
      commands.forEach(cmd => {
        mcBot.chat(cmd);
        console.log('Отправлено:', cmd);
      });
    }
  }, intervalSec * 1000);
  console.log(`Авто-команды: ${commands.join(', ')} каждые ${intervalSec} сек.`);
}

function stopAutoCommands() {
  if (commandInterval) {
    clearInterval(commandInterval);
    commandInterval = null;
  }
}

bot.onText(/\/start/, (msg) => {
  process.env.TG_CHAT_ID = msg.chat.id;
  bot.sendMessage(msg.chat.id, 'Привет! Бот запущен.\n/connect — подключиться\n/setcmds 60 /heal,/repair all — авто-команды\n/status — статус');
});

bot.onText(/\/connect/, () => { if (!mcBot) connectMC(); });

bot.onText(/\/disconnect/, () => {
  if (mcBot) { mcBot.quit(); mcBot = null; }
  stopAutoCommands();
  if (process.env.TG_CHAT_ID) bot.sendMessage(process.env.TG_CHAT_ID, '🔌 Отключено.');
});

bot.onText(/\/setcmds (\d+) (.+)/, (msg, match) => {
  const sec = parseInt(match[1], 10);
  const cmds = match[2].split(',').map(s => s.trim());
  startAutoCommands(cmds, sec);
  bot.sendMessage(msg.chat.id, `✅ Авто-команды: ${cmds.join(', ')} каждые ${sec} сек.`);
});

bot.onText(/\/stopcmds/, (msg) => {
  stopAutoCommands();
  bot.sendMessage(msg.chat.id, '⏹ Авто-команды остановлены.');
});

bot.onText(/\/status/, (msg) => {
  if (!mcBot || !mcBot.entity) {
    bot.sendMessage(msg.chat.id, 'Бот не подключён.');
    return;
  }
  const p = mcBot.entity.position;
  bot.sendMessage(msg.chat.id, `📊 Позиция: ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}\n❤️ Здоровье: ${mcBot.health}/20`);
});

connectMC();
