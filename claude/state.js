/* Shared mutable state */

let currentModule = 'shards'; // 'shards' | 'books' | 'portfolio' | 'crafts' | 'essence'
let fusionData = null;
let enchantsData = null;
let craftRecipesData = null;
let essenceRecipes = {};
let itemNames = {};
let slayerXp = {};
let dataManifest = null;
let productsData = {};
let shardPrices = {};
let bookPrices = {};

let allShardResults = [];
let allBookResults = [];
let allPortfolioResults = [];
let allCraftResults = [];
let allEssenceResults = [];
let portfolioSummaryData = {};

let lastUpdated = null;
let activeFilterCategory = 'all';
let autoTimeEnabled = true;
let goldilocksFilter = false;

// Player & Profile Unlocks Data for Craft Flipper
let playerUuid = null;
let playerProfiles = [];
let activeProfileId = null;
let activeMemberData = null;
let unlockedOnlyFilter = true;

let BAZAAR_TAX = DEFAULT_BAZAAR_TAX;
