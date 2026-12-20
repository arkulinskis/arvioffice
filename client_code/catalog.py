"""The fourteen ArviOffice apps, in directory order (the landing's lobby board and app list draw from this).

Each app is its own Anvil app. Seven live on an arvioffice.com subdomain (https://<sub>.arvioffice.com); seven keep the
domain they already had (prepsto.com, planplate.com, ...), and ArviOffice lists that domain. Short addresses on the
hub (arvioffice.com/<key> and arvioffice.com/<alias>) are answered by server_code/Redirects.py, which keeps the same
keys, aliases, subdomains and domains: tools/testing/test_server.py fails if the two lists drift apart.

Two sections: "crm" (customers and bookings: apps a business runs its customers through) and "tools" (business
tools: the team's own work). The suite numbers are the lobby board's floors: 1 customers, 2 team, 3 quality and
watch, 4 the lab.
"""

DOMAIN = "arvioffice.com"

SECTIONS = [
    ("all", "Everything"),
    ("crm", "Customers & bookings"),
    ("tools", "Business tools"),
]

FLOORS = {"1": "Customers", "2": "Team", "3": "Quality", "4": "Lab"}

# home: a domain = keeps its own domain; None = lives at <sub>.arvioffice.com
APPS = [
    {"key": "planplate", "alias": "restaurant", "sub": None, "home": "planplate.com", "section": "crm",
     "suite": "101", "name": "PlanPlate", "kind": "Restaurant reservations",
     "line": "Bookings for every restaurant you run: opening hours, a drag-and-drop floor plan, menus, events and a booking form for your website.",
     "who": "Restaurant owners, one to ten restaurants"},
    {"key": "arvistay", "alias": "hotel", "sub": None, "home": "arvistay.com", "section": "crm",
     "suite": "102", "name": "ArviStay", "kind": "Hotel websites",
     "line": "An Art Nouveau website for a small hotel: rooms, videos, 360-degree tours, a 3D neighbourhood map and a guest inbox.",
     "who": "Small and boutique hotels"},
    {"key": "healthbooker", "alias": "yoga", "sub": None, "home": "arvibook.com", "section": "crm",
     "suite": "103", "name": "ArviBook", "kind": "Studio bookings",
     "line": "Students book classes across studios with one account; studios get scheduling, passes, teacher subs and pay, with no commission.",
     "who": "Yoga studios, front desks and teachers"},
    {"key": "goodlandlord", "alias": "rent", "sub": "goodlandlord", "home": None, "section": "crm",
     "suite": "104", "name": "Good Landlord", "kind": "Rental management",
     "line": "Rent, expenses, mortgage and long-term profit per property, plus a private, tamper-evident record of tenant messages and repairs.",
     "who": "Small landlords"},
    {"key": "hr", "alias": "people", "sub": "hr", "home": None, "section": "tools",
     "suite": "201", "name": "HR Platform", "kind": "HR workspace",
     "line": "Employee records, org chart, time off, hiring with a careers page, onboarding, reviews and eNPS in one private workspace.",
     "who": "Companies of 5 to 500 people"},
    {"key": "autoagile", "alias": "agile", "sub": "autoagile", "home": None, "section": "tools",
     "suite": "202", "name": "AutoAgile", "kind": "Agile board",
     "line": "Kanban, sprints and roadmaps for crews of human and AI developers, with an agent API and estimates that check complexity.",
     "who": "Software teams with AI agents"},
    {"key": "fillfox", "alias": "forms", "sub": "fillfox", "home": None, "section": "tools",
     "suite": "203", "name": "Fillfox", "kind": "Form builder",
     "line": "Write a form like a document, share a link, and see every answer and where people stopped. Logic, quizzes and signatures included.",
     "who": "Small businesses, clubs and teachers"},
    {"key": "sheetsmith", "alias": "excel", "sub": "sheetsmith", "home": None, "section": "tools",
     "suite": "204", "name": "Sheetsmith", "kind": "Excel to web app",
     "line": "Upload a workbook with its tables, formulas, rules and VBA macros and get a web app your whole team can use on the office network.",
     "who": "Teams that run on one big workbook"},
    {"key": "prepsto", "alias": "feedback", "sub": None, "home": "prepsto.com", "section": "tools",
     "suite": "301", "name": "Prepsto", "kind": "Customer feedback",
     "line": "A feedback panel for any website from one link: collect, triage and turn feedback into user stories people can follow.",
     "who": "Makers of websites and apps"},
    {"key": "clearstone", "alias": "compliance", "sub": None, "home": "appclearstone.com", "section": "tools",
     "suite": "302", "name": "Clearstone", "kind": "Compliance checklists",
     "line": "Answer eight questions to see which frameworks your app needs (SOC 2, ISO 27001, HIPAA, Law 25), then work one plan.",
     "who": "Software startups, especially health and AI"},
    {"key": "vitalrpa", "alias": "uptime", "sub": None, "home": "vitalrpa.com", "section": "tools",
     "suite": "303", "name": "VitalRPA", "kind": "Website robots",
     "line": "Hourly uptime checks, SSL and domain expiry watch, a tiny visitor beacon, and playbooks that act when a site breaks.",
     "who": "Agencies and teams with many websites"},
    {"key": "robointern", "alias": "models", "sub": None, "home": "robointern.com", "section": "tools",
     "suite": "401", "name": "RoboIntern", "kind": "Model picker",
     "line": "Describe your data as columns and get the right prediction models ranked, the maths explained and the Python written.",
     "who": "Analysts, developers and students"},
    {"key": "ml", "alias": "demos", "sub": "ml", "home": None, "section": "tools",
     "suite": "402", "name": "ML Showcase", "kind": "Machine learning demos",
     "line": "52 working demos, from private transcripts and receipt reading to background removal and Claude agents, with install steps.",
     "who": "Owners deciding what AI can do for them"},
    {"key": "tickerdesk", "alias": "markets", "sub": "tickerdesk", "home": None, "section": "tools",
     "suite": "403", "name": "Ticker Desk", "kind": "Market terminal",
     "line": "A free market terminal with a command line: charts, world markets, headlines, backtests of classic rules and portfolio risk.",
     "who": "Owners and teams who follow the markets"},
]


def address(app):
    """Where an app lives, without https://: its own domain, or <sub>.arvioffice.com."""
    return app["home"] or "%s.%s" % (app["sub"], DOMAIN)


def section_name(section):
    return dict(SECTIONS).get(section, "")


def find(word):
    """An app by key or alias (case-insensitive), or None."""
    word = (word or "").strip().lower()
    for a in APPS:
        if word in (a["key"], a["alias"]):
            return a
    return None


def items(section="all"):
    """Rows for the RepeatingPanels: the app plus its address, hub link, floor and section name."""
    out = []
    for i, a in enumerate(APPS):
        if section != "all" and a["section"] != section:
            continue
        row = dict(a)
        row.update(n=str(i + 1), addr=address(a), go="/" + str(a["key"]),
                   floor=FLOORS[str(a["suite"])[0]], section_name=section_name(str(a["section"])),
                   badge="Own website" if a["home"] else "")
        out.append(row)
    return out
