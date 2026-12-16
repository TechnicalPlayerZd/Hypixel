const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const PARITY_DIR = path.join(ROOT, "tmp/parity");

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, "utf8"));
}

const gameData = readJson(path.join(ROOT, "data/game-data.json"));

const products = readJson(path.join(PARITY_DIR, "products.json"));
const recipes = readJson(path.join(ROOT, "data/craft-recipes.json"));

const context = vm.createContext({
    console,
    document: {
        getElementById() {
            return {
                textContent: "",
                innerHTML: "",
                value: "",
            };
        },
    },
});

function load(relativePath) {
    const filename = path.join(ROOT, relativePath);
    const source = fs.readFileSync(filename, "utf8");
    vm.runInContext(source, context, { filename });
}

// Load the original application code in dependency order.
load("claude/config.js");
load("claude/state.js");
load("claude/format.js");
load("claude/orderBook.js");
load("claude/durations.js");
load("claude/playerProfile.js");
load("claude/crafts.js");

// Initialize the lexical variables declared by the original modules.
context.__products = products;
context.__recipes = recipes;
context.__itemNames = gameData.itemNames || {};
context.__slayerXp = gameData.slayerXp || {};

vm.runInContext(`
    productsData = __products;
    craftRecipesData = __recipes;
    itemNames = __itemNames;
    slayerXp = __slayerXp;

    activeMemberData = null;
    unlockedOnlyFilter = false;

    cfg.inputMode = "instabuy";
    cfg.outputMode = "instasell";
    cfg.batchQty = 10;
    cfg.sortBy = "percent";
    cfg.maxTotalTime = null;

    BAZAAR_TAX = 0.01125;

    computeCraftFlips();
`, context);

const jsResults = JSON.parse(
    vm.runInContext("JSON.stringify(allCraftResults)", context)
);

const pythonResults = readJson(
    path.join(PARITY_DIR, "python-crafts.json")
);

fs.writeFileSync(
    path.join(PARITY_DIR, "javascript-crafts.json"),
    JSON.stringify(jsResults, null, 2)
);

function key(result) {
    return result.itemId;
}

function compareValues(a, b, currentPath, differences) {
    if (typeof a === "number" && typeof b === "number") {
        const tolerance = Math.max(1e-8, Math.abs(a) * 1e-9);

        if (Math.abs(a - b) > tolerance) {
            differences.push({
                path: currentPath,
                javascript: a,
                python: b,
                difference: a - b,
            });
        }
        return;
    }

    if (a === b) return;

    if (
        a === null ||
        b === null ||
        typeof a !== "object" ||
        typeof b !== "object"
    ) {
        differences.push({
            path: currentPath,
            javascript: a,
            python: b,
        });
        return;
    }

    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);

    for (const k of keys) {
        if (!(k in a) || !(k in b)) {
            differences.push({
                path: `${currentPath}.${k}`,
                javascript: a[k],
                python: b[k],
                issue: "Missing field",
            });
            continue;
        }

        compareValues(a[k], b[k], `${currentPath}.${k}`, differences);
    }
}

const jsMap = new Map(jsResults.map(r => [key(r), r]));
const pyMap = new Map(pythonResults.map(r => [key(r), r]));

const jsOnly = [...jsMap.keys()].filter(k => !pyMap.has(k));
const pyOnly = [...pyMap.keys()].filter(k => !jsMap.has(k));

const differences = [];

for (const [resultKey, jsResult] of jsMap) {
    const pyResult = pyMap.get(resultKey);
    if (!pyResult) continue;

    compareValues(jsResult, pyResult, resultKey, differences);
}

console.log("\n===== CRAFT CALCULATOR PARITY =====");
console.log("JavaScript results:", jsResults.length);
console.log("Python results:", pythonResults.length);
console.log("JavaScript only:", jsOnly.length);
console.log("Python only:", pyOnly.length);
console.log("Field differences:", differences.length);

if (jsOnly.length) {
    console.log("\nMissing from Python:");
    console.log(jsOnly.join("\n"));
}

if (pyOnly.length) {
    console.log("\nMissing from JavaScript:");
    console.log(pyOnly.join("\n"));
}

if (differences.length) {
    console.log("\nFirst 40 field differences:");
    console.log(JSON.stringify(differences.slice(0, 40), null, 2));
}

if (!jsOnly.length && !pyOnly.length && !differences.length) {
    console.log("\nPASS: JavaScript and Python results match.");
} else {
    console.log("\nFAIL: Calculator outputs differ.");
}
