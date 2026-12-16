#!/usr/bin/env python3
"""Lyn's Flipper, command-line edition. Run: python main.py shards"""
import argparse
import os
import sys

from books import book_flips
from config import TOP_N, Settings
from data import GameData
from market import build_book_prices, build_shard_prices, fetch_products
from player_profile import load_member, unlock_checker
from portfolio import build_portfolio
from recipes import craft_flips, essence_flips
from render import print_flip, print_portfolio
from shards import ShardOptimizer
from utils import format_duration, parse_number, parse_time


def parse_args(argv=None):
    p = argparse.ArgumentParser(description="Hypixel Skyblock Bazaar flip finder")
    p.add_argument("module", choices=["shards", "books", "portfolio", "crafts", "essence"])
    p.add_argument("--data", default="data", help="folder with the JSON databases")
    p.add_argument("--bazaar-file", help="use a saved Bazaar JSON instead of the live API")
    p.add_argument("--preset", choices=["insta", "order"], default="insta")
    p.add_argument("--input", choices=["instabuy", "buy_order"], dest="input_mode")
    p.add_argument("--output", choices=["instasell", "sell_order"], dest="output_mode")
    p.add_argument("--sort", choices=["percent", "profit", "fusions", "time"],
                   default="percent")
    p.add_argument("--qty", type=int, default=10, help="batch size")
    p.add_argument("--max-time", help="e.g. 30m, 5h, 2d")
    p.add_argument("--tax", type=float, default=1.125, help="Bazaar tax in percent")
    p.add_argument("--filter", default="", help="match on name")
    p.add_argument("--category", help="rarity, book type, craft tier or essence type")
    p.add_argument("--top", type=int, default=TOP_N)
    p.add_argument("--details", action="store_true", help="show fusion/combine trees")

    g = p.add_argument_group("portfolio")
    g.add_argument("--capital", default="220m")
    g.add_argument("--slots", type=int, default=12)
    g.add_argument("--time", default="5h", help="how long until you come back")
    g.add_argument("--no-auto-time", action="store_true")
    g.add_argument("--anti-bot", action="store_true")

    g = p.add_argument_group("crafts (API key from HYPIXEL_API_KEY)")
    g.add_argument("--username", help="Minecraft name, to filter by unlocked recipes")
    g.add_argument("--profile", help="Skyblock profile name")
    g.add_argument("--all-recipes", action="store_true", help="ignore unlocks")

    args = p.parse_args(argv)
    if not 0 <= args.tax <= 100:
        p.error("--tax must be between 0 and 100")
    return args


def settings_from(args):
    insta = args.preset == "insta"
    return Settings(
        input_mode=args.input_mode or ("instabuy" if insta else "buy_order"),
        output_mode=args.output_mode or ("instasell" if insta else "sell_order"),
        sort_by=args.sort,
        batch_qty=max(1, args.qty),
        max_total_time=parse_time(args.max_time),
        tax=args.tax / 100,
    )


def craft_results(args, products, data, settings):
    checker = unlock_checker(None, data.slayer_xp)
    if args.username:
        api_key = os.environ.get("HYPIXEL_API_KEY", "").strip()
        if not api_key:
            sys.exit("Set the HYPIXEL_API_KEY environment variable to look up a player.")
        name, member = load_member(args.username, api_key, args.profile)
        print(f"Player profile: {name}")
        if not args.all_recipes:
            checker = unlock_checker(member, data.slayer_xp)
    return craft_flips(products, data, settings, checker)


def run(args):
    settings = settings_from(args)
    data = GameData(args.data)
    needed = {"shards": (data.fusion, "fusion-data.json"),
              "crafts": (data.craft_recipes, "craft-recipes.json"),
              "essence": (data.essence_recipes, "game-data.json")}
    if args.module in needed and not needed[args.module][0]:
        sys.exit(f"Missing {needed[args.module][1]} in '{args.data}' (see --data).")

    products = fetch_products(args.bazaar_file)
    for warning in data.warnings(products):
        print(f"[!] {warning}", file=sys.stderr)
    text = args.filter.lower().strip()

    if args.module == "portfolio":
        capital = parse_number(args.capital)
        result = build_portfolio(
            products, data, settings.tax, capital, max(1, args.slots),
            parse_time(args.time), not args.no_auto_time, args.anti_bot)
        rows = [r for r in result["portfolio"]
                if text in r["name"].lower() or text in r["product_id"].lower()]
        if not result["portfolio"]:
            print("No viable portfolio slots for this capital and these limits.")
            return
        print_portfolio(result, capital, rows)
        return

    if args.module == "shards":
        results = ShardOptimizer(data.fusion, build_shard_prices(products), settings).flips()
        fields = ("name",)
    elif args.module == "books":
        results = book_flips(build_book_prices(products), data.enchants, settings)
        fields = ("name", "key")
    elif args.module == "crafts":
        results = craft_results(args, products, data, settings)
        fields = ("name", "item_id")
    else:
        results = essence_flips(products, data, settings)
        fields = ("name", "shop")

    limit = f" (within {format_duration(settings.max_total_time)})" \
        if settings.max_total_time else ""
    print(f"{len(results)} profitable {args.module} flips for "
          f"{settings.batch_qty} units{limit}\n")

    if args.category:
        results = [r for r in results if r["category"] == args.category.lower()]
    if text:
        results = [r for r in results if any(text in r[f].lower() for f in fields)]
    if args.module != "essence":
        results = results[:max(0, args.top)]
    if not results:
        print("No results to show.")
    for rank, result in enumerate(results, 1):
        print_flip(rank, result, settings, args.details)


def main():
    try:
        run(parse_args())
    except (OSError, ValueError) as error:
        sys.exit(f"ERROR: {error}")


if __name__ == "__main__":
    main()
