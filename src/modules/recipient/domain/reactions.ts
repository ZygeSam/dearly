export const reactionChoices = {
  made_my_day: "This made my day",
  feel_appreciated: "I feel appreciated",
  unexpected: "I wasn't expecting this",
  grateful: "I am grateful",
  say_something_back: "I want to say something back",
} as const;
export type Reaction = keyof typeof reactionChoices;
