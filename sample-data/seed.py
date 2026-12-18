#!/usr/bin/env python3
"""Seed made-up Jira tickets and Confluence pages for the Codegeist demo.

Run this on your own machine against your Forge demo site (or dev site).
Uses only the Python standard library.

Before you run it:
  1. In Jira, create a project with key SEC (any software or business template).
  2. In Confluence, create a space with key COMP (or let this script try).
  3. Create a classic API token at id.atlassian.com > Security > API tokens
     (the Forge-scoped token from `forge login` may not work for REST calls).

Usage:
  export ATLASSIAN_SITE=https://your-site.atlassian.net
  export ATLASSIAN_EMAIL=you@example.com
  export ATLASSIAN_API_TOKEN=...
  python3 seed.py --dry-run     # show what would be created
  python3 seed.py               # create it
"""
import argparse
import base64
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))


def load(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return json.load(f)


class Client:
    def __init__(self, site, email, token, dry_run):
        self.site = site.rstrip("/")
        self.auth = base64.b64encode(f"{email}:{token}".encode()).decode()
        self.dry_run = dry_run

    def call(self, method, path, body=None):
        if self.dry_run and method != "GET":
            print(f"[dry-run] {method} {path}")
            if body is not None:
                print(json.dumps(body, indent=2)[:600])
            return {}
        req = urllib.request.Request(
            self.site + path,
            method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={
                "Authorization": f"Basic {self.auth}",
                "Accept": "application/json",
                "Content-Type": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:500]
            raise RuntimeError(f"{method} {path} -> {e.code}: {detail}") from None


def adf(lines):
    return {
        "type": "doc",
        "version": 1,
        "content": [
            {"type": "paragraph", "content": [{"type": "text", "text": line}]}
            for line in lines
        ],
    }


def date_ago(days):
    return (dt.date.today() - dt.timedelta(days=days)).isoformat()


def seed_jira(c, data):
    key = data["project_key"]
    if not c.dry_run:
        c.call("GET", f"/rest/api/3/project/{key}")  # fails early if missing
    for item in data["issues"]:
        fields = {
            "project": {"key": key},
            "issuetype": {"name": "Task"},
            "summary": item["summary"],
            "labels": item["labels"],
            "duedate": date_ago(item["days_ago"]),
            "description": adf(item["body"] + [f"Evidence date: {date_ago(item['days_ago'])}"]),
        }
        if item.get("priority"):
            fields["priority"] = {"name": item["priority"]}
        try:
            res = c.call("POST", "/rest/api/3/issue", {"fields": fields})
        except RuntimeError as e:
            if "priority" in fields and "priority" in str(e):
                fields.pop("priority")
                fields["description"] = adf(
                    item["body"] + [f"Priority: {item['priority']}", f"Evidence date: {date_ago(item['days_ago'])}"]
                )
                res = c.call("POST", "/rest/api/3/issue", {"fields": fields})
            else:
                raise
        issue_key = res.get("key", "(dry-run)")
        print(f"Jira  {issue_key:10} {item['summary']}")
        if item.get("done") and not c.dry_run:
            trans = c.call("GET", f"/rest/api/3/issue/{issue_key}/transitions")["transitions"]
            done = next((t for t in trans if t["to"]["statusCategory"]["key"] == "done"), None)
            if done:
                c.call("POST", f"/rest/api/3/issue/{issue_key}/transitions", {"transition": {"id": done["id"]}})
            else:
                print(f"      could not find a Done transition for {issue_key}; move it by hand")


def seed_confluence(c, data):
    space = data["space_key"]
    if not c.dry_run:
        try:
            c.call("GET", f"/wiki/rest/api/space/{space}")
        except RuntimeError:
            c.call("POST", "/wiki/rest/api/space", {"key": space, "name": "Compliance"})
            print(f"Created Confluence space {space}")
    for page in data["pages"]:
        body = page["body"].replace("{date}", date_ago(page["days_ago"]))
        res = c.call(
            "POST",
            "/wiki/rest/api/content",
            {
                "type": "page",
                "title": page["title"],
                "space": {"key": space},
                "body": {"storage": {"value": body, "representation": "storage"}},
            },
        )
        page_id = res.get("id")
        if page_id:
            c.call("POST", f"/wiki/rest/api/content/{page_id}/label", [{"prefix": "global", "name": l} for l in page["labels"]])
        print(f"Page  {page_id or '(dry-run)':10} {page['title']}")


def check_site(c):
    """Fail early, with a readable message, if the site or the login is wrong."""
    try:
        me = c.call("GET", "/rest/api/3/myself")
    except RuntimeError as e:
        text = str(e)
        if "temporarily unavailable" in text or " 404" in text:
            sys.exit(f"{c.site} is not serving Jira right now. Check ATLASSIAN_SITE is your site's address "
                     "(https://name.atlassian.net, nothing after .net), open it in a browser to see that "
                     "Jira loads, and if the site is new, wait a few minutes and try again.\n" + text)
        if " 401" in text or " 403" in text:
            sys.exit("The site rejected the login. Check ATLASSIAN_EMAIL is your Atlassian email and "
                     "ATLASSIAN_API_TOKEN is a classic API token from that account.\n" + text)
        raise
    print(f"Connected to {c.site} as {me.get('displayName') or me.get('emailAddress') or 'you'}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only", choices=["jira", "confluence"])
    args = ap.parse_args()

    # strip(): Windows `set NAME=value ` keeps a trailing space.
    site = os.environ.get("ATLASSIAN_SITE", "https://example.atlassian.net").strip().strip('"')
    email = os.environ.get("ATLASSIAN_EMAIL", "").strip().strip('"')
    token = os.environ.get("ATLASSIAN_API_TOKEN", "").strip().strip('"')
    if not args.dry_run and not (email and token and "ATLASSIAN_SITE" in os.environ):
        sys.exit("Set ATLASSIAN_SITE, ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN first.")

    c = Client(site, email, token, args.dry_run)
    if not args.dry_run:
        check_site(c)
    if args.only in (None, "jira"):
        seed_jira(c, load("jira-issues.json"))
    if args.only in (None, "confluence"):
        seed_confluence(c, load("confluence-pages.json"))


if __name__ == "__main__":
    main()
