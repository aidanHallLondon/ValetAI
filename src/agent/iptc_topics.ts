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
      { id: "iptc-sport-football", label: "Football & Soccer", description: "Football, soccer, Premier League, FA Cup, First Division, Champions League, World Cup, Arsenal, Liverpool, Manchester, goals, managers, midfielders, strikers, transfers." },
      { id: "iptc-sport-rugby", label: "Rugby", description: "Rugby union, rugby league, Six Nations, All Blacks, England rugby, Twickenham, tries." },
      { id: "iptc-sport-cricket", label: "Cricket", description: "Cricket, Test matches, Ashes, T20, ODI, wickets, batting, bowling, Pat Cummins." },
      { id: "iptc-sport-motorsport", label: "Motorsport & F1", description: "Formula 1, F1, Grand Prix, MotoGP, racing drivers, constructors, qualifying." },
      { id: "iptc-sport-tennis-golf", label: "Tennis, Golf & Athletics", description: "Tennis, WTA, ATP, Grand Slam, golf, Olympics, athletics, swimming, boxing." },
    ],
  },
  {
    id: "iptc-war",
    label: "Conflict, War & Peace",
    description: "Armed conflict, military operations, defense, peace negotiations, and terrorism.",
    children: [
      { id: "iptc-war-armed", label: "Armed Conflict & Military", description: "War, military strikes, drones, missiles, frontlines, Ukraine, Russia, Gaza, Israel, defense." },
      { id: "iptc-war-diplomacy", label: "Peace Talks & Geopolitics", description: "Ceasefire, peace talks, sanctions, NATO, international diplomacy, foreign policy, national security." },
    ],
  },
  {
    id: "iptc-scitech",
    label: "Science & Technology",
    description: "Artificial intelligence, computing, software, hardware, cybersecurity, and scientific research.",
    children: [
      { id: "iptc-tech-ai", label: "Artificial Intelligence", description: "Artificial intelligence, LLMs, ChatGPT, OpenAI, Anthropic, Claude, Gemini, AI agents, machine learning." },
      { id: "iptc-tech-hardware", label: "Chips, Hardware & Devices", description: "Semiconductors, Nvidia, GPUs, Apple, iPhone, Mac, laptops, smartphones, consumer electronics." },
      { id: "iptc-tech-software", label: "Software, Cloud & Outages", description: "Cloud computing, Microsoft, Google, SaaS, software updates, server outages, apps, operating systems." },
      { id: "iptc-tech-cyber", label: "Cybersecurity & Privacy", description: "Cybersecurity, data breaches, hackers, ransomware, malware, encryption, digital privacy." },
      { id: "iptc-sci-space", label: "Space & Science", description: "Space exploration, NASA, SpaceX, rockets, astronomy, physics, climate science, nuclear energy." },
    ],
  },
  {
    id: "iptc-politics",
    label: "Politics",
    description: "Government, elections, legislation, public policy, and political leaders.",
    children: [
      { id: "iptc-pol-gov", label: "Government & Public Policy", description: "Parliament, Congress, ministers, Prime Minister, welfare reform, taxation, public spending, legislation." },
      { id: "iptc-pol-elections", label: "Elections & Parties", description: "Elections, voting, political campaigns, polls, Democrats, Republicans, Labour, Conservative." },
    ],
  },
  {
    id: "iptc-economy",
    label: "Economy, Business & Finance",
    description: "Markets, companies, retail, banking, startups, and macroeconomics.",
    children: [
      { id: "iptc-econ-markets", label: "Markets & Corporate News", description: "Stock market, earnings, CEOs, mergers, acquisitions, startups, venture capital, IPOs." },
      { id: "iptc-econ-retail", label: "Retail & Consumer Business", description: "Retail stores, Amazon, Black Friday, shopping, supermarkets, consumer prices, cost of living." },
      { id: "iptc-econ-macro", label: "Macroeconomy & Jobs", description: "Inflation, interest rates, central banks, GDP, employment, jobs, wages, trade tariffs." },
    ],
  },
  {
    id: "iptc-crime",
    label: "Crime, Law & Justice",
    description: "Criminal investigations, policing, courts, trials, and legal rulings.",
    children: [
      { id: "iptc-crime-police", label: "Policing & Investigations", description: "Police, arrests, criminal investigations, shootings, fraud, smuggling, missing persons." },
      { id: "iptc-crime-courts", label: "Courts, Trials & Sentences", description: "Court trials, judges, verdicts, prison sentences, lawsuits, legal appeals, sexual assault cases." },
    ],
  },
  {
    id: "iptc-arts",
    label: "Arts, Culture & Entertainment",
    description: "Film, television, music, gaming, books, and celebrity culture.",
    children: [
      { id: "iptc-arts-film", label: "Film, TV & Streaming", description: "Movies, cinema, Netflix, television series, actors, directors, Hollywood, James Bond." },
      { id: "iptc-arts-music", label: "Music & Concerts", description: "Music albums, singers, tours, Eurovision, Grammys, pop stars, concerts, festivals." },
      { id: "iptc-arts-gaming", label: "Video Games & Media", description: "Video games, Xbox, PlayStation, Nintendo, Grand Theft Auto, gaming studios." },
      { id: "iptc-arts-celeb", label: "Celebrity & Royals", description: "Celebrities, royal family, Prince Harry, Meghan, public appearances, fame." },
    ],
  },
  {
    id: "iptc-health",
    label: "Health",
    description: "Medicine, healthcare systems, public health, and medical research.",
    children: [
      { id: "iptc-health-med", label: "Medicine & Healthcare", description: "Hospitals, NHS, doctors, diseases, vaccines, mental health, medical breakthroughs, drugs." },
    ],
  },
  {
    id: "iptc-society",
    label: "Society",
    description: "Communities, education, social issues, charity, and local life.",
    children: [
      { id: "iptc-soc-local", label: "Local & Community Life", description: "Local councils, towns, libraries, Remembrance Day, community events, housing, transport." },
      { id: "iptc-soc-edu", label: "Education & Youth", description: "Schools, universities, students, apprenticeships, youth training, teachers." },
      { id: "iptc-soc-obits", label: "Obituaries & Tributes", description: "Obituaries, deaths, tributes, memorials, passing of notable figures, aged, died." },
    ],
  },
  {
    id: "iptc-disaster",
    label: "Disaster, Accident & Weather",
    description: "Natural disasters, severe weather, transport accidents, and emergencies.",
    children: [
      { id: "iptc-dis-weather", label: "Weather & Disasters", description: "Storms, flooding, fog, earthquakes, wildfires, plane crashes, travel disruption." },
    ],
  },
];
