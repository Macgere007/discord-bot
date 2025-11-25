// ============================================================
//  LuxCitra Bot
// ============================================================

const {
  Client,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
  SlashCommandBuilder,
} = require("discord.js");
const fs = require("fs");
require("dotenv").config();

// ============================================================
//  CLIENT SETUP
// ============================================================
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

// ============================================================
//  XP SYSTEM
// ============================================================
const USERDATA_FILE = "./userdata.json";
const XP_PER_MESSAGE = 15;
const XP_COOLDOWN = 60000;
const SAVE_INTERVAL = 30000;

let userData = {};
const lastMessageTime = new Map();
let saveScheduled = false;

function loadUserData() {
  try {
    if (!fs.existsSync(USERDATA_FILE)) fs.writeFileSync(USERDATA_FILE, "{}");
    const data = fs.readFileSync(USERDATA_FILE, "utf8");
    return JSON.parse(data);
  } catch {
    return {};
  }
}

async function saveUserData() {
  await fs.promises.writeFile(USERDATA_FILE, JSON.stringify(userData, null, 2));
}

function scheduleSave() {
  if (saveScheduled) return;
  saveScheduled = true;
  setTimeout(async () => {
    await saveUserData();
    saveScheduled = false;
  }, SAVE_INTERVAL);
}

function calculateLevel(xp) {
  return Math.floor(0.1 * Math.sqrt(xp));
}

function getXPForLevel(level) {
  return Math.pow(level / 0.1, 2);
}

// ============================================================
//  READY EVENT
// ============================================================
client.once(Events.ClientReady, () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
  userData = loadUserData();
});

// ============================================================
//  MESSAGE XP HANDLER
// ============================================================
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;

  const userId = message.author.id;
  const guildId = message.guild.id;
  const now = Date.now();
  const key = `${guildId}-${userId}`;

  if (now - (lastMessageTime.get(key) || 0) < XP_COOLDOWN) return;
  lastMessageTime.set(key, now);

  if (!userData[guildId]) userData[guildId] = {};
  if (!userData[guildId][userId]) userData[guildId][userId] = { xp: 0, level: 0 };

  const oldLevel = userData[guildId][userId].level;

  userData[guildId][userId].xp += XP_PER_MESSAGE;
  userData[guildId][userId].level = calculateLevel(userData[guildId][userId].xp);

  scheduleSave();

  if (userData[guildId][userId].level > oldLevel) {
    await message.channel.send(
      `🎊 Congrats ${message.author}! Level **${userData[guildId][userId].level}**!`
    );
  }
});

// ============================================================
//  INTERACTIONS
// ============================================================
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const guildId = interaction.guild?.id;
  const userId = interaction.user?.id;

  // ---------------- Ping
  if (interaction.commandName === "ping") return interaction.reply("Pong!");

  // ---------------- Hi
  if (interaction.commandName === "hi")
    return interaction.reply("Hi! I AM LUXCITRA'S BOT.");

  // ---------------- Rank
  if (interaction.commandName === "rank") {
    if (!userData[guildId]) userData[guildId] = {};
    if (!userData[guildId][userId]) userData[guildId][userId] = { xp: 0, level: 0 };

    const { xp, level } = userData[guildId][userId];
    const nextXP = Math.ceil(getXPForLevel(level + 1) - xp);

    return interaction.reply(
      `📊 **Stats**\nLevel: ${level}\nXP: ${xp}\nNext: ${nextXP} XP`
    );
  }

  // (Purge & Play commands are removed)
});

// ============================================================
//  SAFE SHUTDOWN
// ============================================================
process.on("SIGINT", async () => { await saveUserData(); process.exit(0); });
process.on("SIGTERM", async () => { await saveUserData(); process.exit(0); });

// ============================================================
//  REGISTER SLASH COMMANDS
// ============================================================
const commands = [
  new SlashCommandBuilder().setName("ping").setDescription("Pong!"),
  new SlashCommandBuilder().setName("hi").setDescription("Say hello"),
  new SlashCommandBuilder().setName("rank").setDescription("Check your XP/Level"),
].map(cmd => cmd.toJSON());

const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);

(async () => {
  try {
    // ============================
    // Register GLOBAL commands
    // ============================
    await rest.put(
      Routes.applicationCommands(process.env.CLIENT_ID),
      { body: commands }
    );
    console.log("🌍 Global commands registered.");

    // ============================
    // Register GUILD commands (for fast updates)
    // ============================
    await rest.put(
      Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
      { body: commands }
    );
    console.log("🏠 Guild commands registered.");

    client.login(process.env.TOKEN);
  } catch (err) {
    console.error(err);
  }
})();
