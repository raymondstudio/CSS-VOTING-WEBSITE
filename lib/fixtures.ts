export type Candidate = {
  id: string;
  name: string;
  position: string;
  level?: string;
  biography: string;
  manifesto: string;
  initials: string;
};

export type ElectionPosition = {
  id: string;
  title: string;
  candidates: Candidate[];
};

export const election = {
  title: "2026 Departmental Executive Elections",
  status: "Upcoming",
  startsAt: "2026-12-28T09:00:00+01:00",
  endsAt: "2027-01-04T18:00:00+01:00",
};

export const positions: ElectionPosition[] = [
  {
    id: "president",
    title: "President",
    candidates: [
      {
        id: "adaobi",
        name: "Adaobi Chukwu",
        position: "President",
        level: "400 Level",
        biography: "A senior Cyber Security student focused on student representation and transparent departmental communication.",
        manifesto: "Build stronger channels between students and departmental leadership, with regular open forums and clear project updates.",
        initials: "AC",
      },
      {
        id: "musa",
        name: "Musa Abdullahi",
        position: "President",
        level: "400 Level",
        biography: "An active departmental peer mentor and community technology coordinator.",
        manifesto: "Expand practical workshops and strengthen access to learning resources across every academic level.",
        initials: "MA",
      },
    ],
  },
  {
    id: "vice-president",
    title: "Vice President",
    candidates: [
      {
        id: "zainab",
        name: "Zainab Bello",
        position: "Vice President",
        level: "300 Level",
        biography: "A student leader with experience in academic support and event coordination.",
        manifesto: "Create inclusive student programs and dependable academic support networks.",
        initials: "ZB",
      },
      {
        id: "ife",
        name: "Ifeanyi Okoro",
        position: "Vice President",
        level: "300 Level",
        biography: "A cybersecurity enthusiast committed to practical skills development.",
        manifesto: "Coordinate more hands-on sessions and connect interested students with peers and mentors.",
        initials: "IO",
      },
    ],
  },
];

export const student = {
  name: "Amina Yusuf",
  matriculation: "CPS/2022/1048",
  email: "amina.yusuf@futminna.edu.ng",
  status: "Verified",
  eligibility: "Eligible",
};
