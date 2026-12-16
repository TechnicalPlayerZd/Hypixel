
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

const context = vm.createContext({
    console,
    document: {
        getElementById() {
            return {
                textContent: "",
                innerHTML: "",
                value: "",
                appendChild() {},
            };
        },
        createElement() {
            return {
                className: "",
                textContent: "",
                onclick: null,
            };
        },
    },
});

function load(relativePath) {
    const filename = path.join(ROOT, relativePath);
    vm.runInContext(
        fs.readFileSync(filename, "utf8"),
        context,
        { filename }
    );
}

load("claude/config.js");
load("claude/state.js");
load("claude/format.js");
load("claude/orderBook.js");
load("claude/durations.js");
load("claude/essence.js");

context.__products = products;
context.__essenceRecipes = gameData.essenceRecipes || {};
context.__itemNames = gameData.itemNames || {};

const inputMode = process.env.INPUT_MODE || "instabuy";
const outputMode = process.env.OUTPUT_MODE || "instasell";

context.__inputMode = inputMode;
context.__outputMode = outputMode;

vm.runInContext(`
    productsData = __products;
    essenceRecipes = __essenceRecipes;
    itemNames = __itemNames;

    activeFilterCategory = "all";

    cfg.inputMode = __inputMode;
    cfg.outputMode = __outputMode;
    cfg.batchQty = 10;
    cfg.sortBy = "percent";
    cfg.maxTotalTime = null;

    BAZAAR_TAX = 0.01125;

    essenceCategories = [];
    renderEssenceFilters = categories => {
        essenceCategories = [...categories].sort();
    };

    computeEssenceFlips();
`, context);

const jsResults = JSON.parse(
    vm.runInContext("JSON.stringify(allEssenceResults)", context)
);

const jsCategories = JSON.parse(
    vm.runInContext("JSON.stringify(essenceCategories)", context)
);
const prefix = `essence-${inputMode}-${outputMode}`;

const pythonResults = readJson(
    path.join(PARITY_DIR, `python-${prefix}.json`)
);

const pythonCategories = readJson(
    path.join(PARITY_DIR, `python-${prefix}-categories.json`)
);

fs.writeFileSync(
    path.join(PARITY_DIR, "javascript-essence.json"),
    JSON.stringify(jsResults, null, 2)
);

function compareValues(a, b, currentPath, differences) {
    if (typeof a === "number" && typeof b === "number") {
        const tolerance = Math.max(1e-8, Math.abs(a) * 1e-9);

        if (Math.abs(a - b) > tolerance) {
            differences.push({
                path: currentPath,
                javascript: a,
                python: b,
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

    for (const key of keys) {
        if (!(key in a) || !(key in b)) {
            differences.push({
                path: `${currentPath}.${key}`,
                javascript: a[key],
                python: b[key],
                issue: "Missing field",
            });
            continue;
        }

        compareValues(a[key], b[key], `${currentPath}.${key}`, differences);
    }
}

const jsMap = new Map(jsResults.map(r => [r.itemId, r]));
const pyMap = new Map(pythonResults.map(r => [r.itemId, r]));

const jsOnly = [...jsMap.keys()].filter(k => !pyMap.has(k));
const pyOnly = [...pyMap.keys()].filter(k => !jsMap.has(k));
const differences = [];

for (const [itemId, jsResult] of jsMap) {
    const pyResult = pyMap.get(itemId);
    if (pyResult) {
        compareValues(jsResult, pyResult, itemId, differences);
    }
}

const categoriesMatch =
    JSON.stringify(jsCategories) === JSON.stringify(pythonCategories);

console.log("\n===== ESSENCE CALCULATOR PARITY =====");
console.log("JavaScript results:", jsResults.length);
console.log("Python results:", pythonResults.length);
console.log("JavaScript only:", jsOnly.length);
console.log("Python only:", pyOnly.length);
console.log("Field differences:", differences.length);
console.log("JavaScript categories:", jsCategories);
console.log("Python categories:", pythonCategories);
console.log("Categories match:", categoriesMatch);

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

if (
    !jsOnly.length &&
    !pyOnly.length &&
    !differences.length &&
    categoriesMatch
) {
    console.log("\nPASS: JavaScript and Python results match.");
} else {
    console.log("\nFAIL: Calculator outputs differ.");
}