
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const PARITY_DIR = path.join(ROOT, "tmp/parity");

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, "utf8"));
}

function extractBlock(source, marker) {
    const start = source.indexOf(marker);

    if (start < 0) {
        throw new Error(`Could not find source marker: ${marker}`);
    }

    const open = source.indexOf("{", start);
    let depth = 0;

    for (let i = open; i < source.length; i++) {
        if (source[i] === "{") depth++;
        if (source[i] === "}") depth--;

        if (depth === 0) {
            return source.slice(start, i + 1);
        }
    }

    throw new Error(`Could not extract block: ${marker}`);
}

const products = readJson(path.join(PARITY_DIR, "products.json"));
const gameData = readJson(path.join(ROOT, "data/game-data.json"));
const frontend = fs.readFileSync(
    path.join(ROOT, "frontend/js/app.js"),
    "utf8"
);

const itemLimits = extractBlock(frontend, "const ITEM_LIMITS =");

const functions = [
    extractBlock(frontend, "function cleanItemName("),
    extractBlock(frontend, "function getItemLimit("),
    extractBlock(frontend, "function analyzeItemCandidate("),
    extractBlock(frontend, "function evaluateSlotCount("),
    extractBlock(frontend, "function optimizePortfolioInternal("),
    extractBlock(frontend, "function findOptimalTimeLimit("),
];

const scenarios = [];

for (const goldilocks of [false, true]) {
    scenarios.push({
        name: `manual-1.5h-goldilocks-${goldilocks}`,
        auto_time: false,
        hours: 1.5,
        max_hours: 5,
        capital: 220_000_000,
        max_slots: 12,
        goldilocks_filter: goldilocks,
    });

    scenarios.push({
        name: `manual-5h-goldilocks-${goldilocks}`,
        auto_time: false,
        hours: 5,
        max_hours: 5,
        capital: 220_000_000,
        max_slots: 12,
        goldilocks_filter: goldilocks,
    });

    scenarios.push({
        name: `auto-5h-goldilocks-${goldilocks}`,
        auto_time: true,
        hours: null,
        max_hours: 5,
        capital: 220_000_000,
        max_slots: 12,
        goldilocks_filter: goldilocks,
    });
}

const context = vm.createContext({
    __products: products,
    __itemNames: gameData.itemNames || {},
});

vm.runInContext(`
    let productsData = __products;
    let itemNames = __itemNames;
    let BAZAAR_TAX = 0.01125;

    ${itemLimits}

    ${functions.join("\n\n")}
`, context);

const jsResults = {};

for (const scenario of scenarios) {
    let result;

    if (scenario.auto_time) {
        result = vm.runInContext(
            `findOptimalTimeLimit(
                ${scenario.capital},
                ${scenario.max_slots},
                ${scenario.max_hours},
                ${scenario.goldilocks_filter}
            )`,
            context
        );
    } else {
        const hours = scenario.hours;
        const targetTurnover = hours !== null && hours > 0 ? hours : 1.5;
        const optGoal = targetTurnover >= 4 ? "batch" : "velocity";

        context.__scenario = {
            capital: scenario.capital,
            maxSlots: scenario.max_slots,
            targetTurnoverHours: targetTurnover,
            comeBackInHours: hours,
            optGoal,
            goldilocksFilter: scenario.goldilocks_filter,
            exactSlots: false,
        };

        result = vm.runInContext(
            "optimizePortfolioInternal(__scenario)",
            context
        );
    }

    jsResults[scenario.name] = JSON.parse(JSON.stringify(result));
}

const payload = {
    products,
    item_names: gameData.itemNames || {},
    scenarios,
};

const python = spawnSync(
    process.env.PYTHON || "python",
    [path.join(__dirname, "portfolio_python.py")],
    {
        input: JSON.stringify(payload),
        encoding: "utf8",
        maxBuffer: 100 * 1024 * 1024,
    }
);

if (python.error) {
    console.error("Python process error:", python.error);
    console.error("Python stderr:", python.stderr);
    console.error("Python stdout:", python.stdout);
    process.exit(1);
}

if (python.status !== 0) {
    console.error("Python exit code:", python.status);
    console.error("Python stderr:", python.stderr);
    console.error("Python stdout:", python.stdout);
    process.exit(python.status || 1);
}

const pyResults = JSON.parse(python.stdout);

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

        compareValues(
            a[key],
            b[key],
            `${currentPath}.${key}`,
            differences
        );
    }
}

let totalDifferences = 0;
let allPassed = true;

console.log("\n===== PORTFOLIO OPTIMIZER PARITY =====");
console.log("Products tested:", Object.keys(products).length);
console.log("Scenarios:", scenarios.length);

for (const scenario of scenarios) {
    const name = scenario.name;
    const js = jsResults[name];
    const py = pyResults[name];
    const differences = [];

    compareValues(js, py, name, differences);

    totalDifferences += differences.length;

    const passed = differences.length === 0;
    if (!passed) allPassed = false;

    console.log(`\n${name}`);
    console.log("  JS portfolio:", js.portfolio.length);
    console.log("  Python portfolio:", py.portfolio.length);
    console.log("  JS spent:", js.total_spent);
    console.log("  Python spent:", py.total_spent);
    console.log("  Differences:", differences.length);
    console.log(passed ? "  PASS" : "  FAIL");

    if (differences.length) {
        console.log(
            JSON.stringify(differences.slice(0, 20), null, 2)
        );
    }
}

console.log("\nTotal field differences:", totalDifferences);

if (allPassed) {
    console.log("\nPASS: All Portfolio scenarios match.");
} else {
    console.log("\nFAIL: Portfolio implementations differ.");
    process.exitCode = 1;
}
