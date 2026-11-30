/**
 * Canonical IPTC Media Topics hierarchy (Level 1 + Level 2) with rich
 * descriptive text for zero-shot embedding classification.
 */
export interface IptcSubtopicDef {
  id: string;
  label: string;
  description: string;
}

export interface IptcMacroTopicDef {
  id: string;
  label: string;
  description: string;
  children: IptcSubtopicDef[];
}

export const IPTC_MEDIA_TOPICS: IptcMacroTopicDef[] = [
  {
    id: "iptc-sport",
    label: "Sport",
    description: "Competitive sports, leagues, tournaments, athletes, and match results.",
    children: [
      { id: "iptc-sport-football", label: "Football", description: "Football, soccer, Premier League, Championship, FA Cup, Champions League, World Cup, Chelsea, Arsenal, Liverpool, Tottenham, Spurs, Manchester, Leeds, Newcastle, goals, own goal, penalty, managers, midfielders, strikers, goalkeeper, transfers, relegation." },
      { id: "iptc-sport-rugby", label: "Rugby", description: "Rugby union, rugby league, Six Nations, All Blacks, England rugby, Twickenham, tries." },
      { id: "iptc-sport-cricket", label: "Cricket", description: "Cricket, Test matches, Ashes, T20, ODI, wickets, batting, bowling, Pat Cummins." },
      { id: "iptc-sport-motorsport", label: "Motorsport", description: "Formula 1, F1, Grand Prix, MotoGP, racing drivers, constructors, qualifying." },
      { id: "iptc-sport-tennis-golf", label: "Tennis & Golf", description: "Tennis, WTA, ATP, Wimbledon, Grand Slam, Davis Cup, golf, PGA, Ryder Cup, Masters." },
      { id: "iptc-sport-other", label: "Other Sports", description: "Boxing, heavyweight fight, snooker, UK Championship snooker, darts, athletics, swimming, cycling, Olympics, horse racing, UFC, MMA." },
    ],
  },
  {
    id: "iptc-war",
    label: "War",
    description: "Conflict, War & Peace — Armed conflict, military operations, defense, peace negotiations, and terrorism.",
    children: [
      { id: "iptc-war-armed", label: "Armed Conflict", description: "War, military strikes, drones, missiles, frontlines, Ukraine, Russia, Gaza, Israel, defense." },
      { id: "iptc-war-diplomacy", label: "Geopolitics", description: "Peace Talks & Geopolitics — Ceasefire, peace talks, sanctions, NATO, international diplomacy, foreign policy, national security." },
    ],
  },
  {
    id: "iptc-scitech",
    label: "Science & Tech",
    description: "Science & Technology — Artificial intelligence, computing, software, hardware, cybersecurity, and scientific research.",
    children: [
      { id: "iptc-tech-ai", label: "AI", description: "Artificial Intelligence — LLMs, ChatGPT, OpenAI, Anthropic, Claude, Gemini, AI agents, machine learning." },
      { id: "iptc-tech-hardware", label: "Hardware", description: "Chips, Hardware & Devices — Semiconductors, Nvidia, GPUs, Apple, iPhone, Mac, laptops, smartphones, consumer electronics." },
      { id: "iptc-tech-software", label: "Software & Cloud", description: "Software, Cloud & Outages — Cloud computing, Microsoft, Google, SaaS, software updates, server outages, apps, operating systems." },
      { id: "iptc-tech-cyber", label: "Cybersecurity", description: "Cybersecurity & Privacy — Data breaches, hackers, ransomware, malware, encryption, digital privacy." },
      { id: "iptc-sci-space", label: "Space & Science", description: "Space exploration, NASA, SpaceX, rockets, astronomy, physics, climate science, nuclear energy." },
    ],
  },
  {
    id: "iptc-politics",
    label: "Politics",
    description: "Government, elections, legislation, public policy, and political leaders.",
    children: [
      { id: "iptc-pol-gov", label: "Public Policy", description: "Government & Public Policy — Parliament, Congress, ministers, Prime Minister, welfare reform, taxation, public spending, legislation." },
      { id: "iptc-pol-elections", label: "Elections", description: "Elections & Parties — Voting, political campaigns, polls, Democrats, Republicans, Labour, Conservative." },
    ],
  },
  {
    id: "iptc-economy",
    label: "Economic",
    description: "Economy, Business & Finance — Markets, companies, retail, banking, startups, and macroeconomics.",
    children: [
      { id: "iptc-econ-markets", label: "Markets", description: "Markets & Corporate News — Stock market, earnings, CEOs, mergers, acquisitions, startups, venture capital, IPOs." },
      { id: "iptc-econ-retail", label: "Retail", description: "Retail & Consumer Business — Retail stores, Amazon, Black Friday, shopping, supermarkets, consumer prices, cost of living." },
      { id: "iptc-econ-macro", label: "Macroeconomy", description: "Macroeconomy & Jobs — Inflation, interest rates, central banks, GDP, employment, jobs, wages, trade tariffs." },
    ],
  },
  {
    id: "iptc-crime",
    label: "Crime & Law",
    description: "Crime, Law & Justice — Criminal investigations, policing, courts, trials, and legal rulings.",
    children: [
      { id: "iptc-crime-police", label: "Policing", description: "Policing & Investigations — Police, arrests, criminal investigations, shootings, fraud, smuggling, missing persons." },
      { id: "iptc-crime-courts", label: "Courts & Trials", description: "Courts, Trials & Sentences — Judges, verdicts, prison sentences, lawsuits, legal appeals, sexual assault cases." },
    ],
  },
  {
    id: "iptc-arts",
    label: "Culture",
    description: "Arts, Culture & Entertainment — Film, television, music, gaming, books, and celebrity culture.",
    children: [
      { id: "iptc-arts-film", label: "Film & TV", description: "Film, TV & Streaming — Movies, cinema, Netflix, television series, actors, directors, Hollywood, James Bond." },
      { id: "iptc-arts-music", label: "Music", description: "Music & Concerts — Music albums, singers, tours, Eurovision, Grammys, pop stars, concerts, festivals." },
      { id: "iptc-arts-gaming", label: "Gaming", description: "Video Games & Media — Video games, Xbox, PlayStation, Nintendo, Grand Theft Auto, gaming studios." },
      { id: "iptc-arts-celeb", label: "Celebrity", description: "Celebrity & Royals — Celebrities, royal family, Prince Harry, Meghan, public appearances, fame." },
    ],
  },
  {
    id: "iptc-health",
    label: "Health",
    description: "Medicine, healthcare systems, public health, and medical research.",
    children: [
      { id: "iptc-health-med", label: "Healthcare", description: "Medicine & Healthcare — Hospitals, NHS, doctors, diseases, vaccines, mental health, medical breakthroughs, drugs." },
    ],
  },
  {
    id: "iptc-society",
    label: "Society",
    description: "Communities, education, social issues, charity, and local life.",
    children: [
      { id: "iptc-soc-local", label: "Local Life", description: "Local & Community Life — Local councils, towns, libraries, Remembrance Day, community events, housing, transport." },
      { id: "iptc-soc-edu", label: "Education", description: "Education & Youth — Schools, universities, students, apprenticeships, youth training, teachers." },
      { id: "iptc-soc-obits", label: "Obituaries", description: "Obituaries & Tributes — Deaths, tributes, memorials, passing of notable figures, aged, died." },
    ],
  },
  {
    id: "iptc-disasters",
    label: "Disasters",
    description: "Disasters & Accidents — Natural disasters, earthquakes, wildfires, transport crashes, and emergencies.",
    children: [
      { id: "iptc-dis-emergencies", label: "Accidents & Crises", description: "Earthquakes, wildfires, plane crashes, rail accidents, industrial fires, emergency response, travel disruption." },
    ],
  },
  {
    id: "iptc-weather",
    label: "Weather",
    description: "Severe Weather & Climate — Storms, flooding, fog, heatwaves, snow, and forecasts.",
    children: [
      { id: "iptc-weather-storms", label: "Storms & Forecasts", description: "Storms, heavy rain, flooding, fog, wind warnings, snow, temperatures, weather forecasts." },
    ],
  },
];
