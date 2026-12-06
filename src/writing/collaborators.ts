import { WritingCollaborator, WritingCollaboratorRole, WritingProject } from "./types";

export const collaboratorRoleGroups: Array<{ label: string; roles: Array<{ value: WritingCollaboratorRole; label: string }> }> = [
  { label: "Writing", roles: [
    { value: "primary-author", label: "Primary author" },
    { value: "co-author", label: "Co-author" },
    { value: "foreword-author", label: "Author of foreword" },
    { value: "editor", label: "Editor" },
    { value: "translator", label: "Translator" },
  ] },
  { label: "Art", roles: [
    { value: "cover-artist", label: "Cover artist" },
    { value: "illustrator", label: "Illustrator" },
    { value: "photographer", label: "Photographer" },
  ] },
  { label: "Other", roles: [{ value: "narrator", label: "Narrator" }] },
];

export function collaboratorRoleLabel(role: WritingCollaboratorRole) {
  return collaboratorRoleGroups.flatMap((group) => group.roles).find((item) => item.value === role)?.label ?? role;
}

export function collaboratorName(collaborator?: WritingCollaborator) {
  return collaborator ? [collaborator.firstName, collaborator.middleName, collaborator.lastName].filter(Boolean).join(" ").trim() : "";
}

function legacyCollaborator(author: string): WritingCollaborator | undefined {
  const words = author.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return undefined;
  return {
    id: "legacy-primary-author",
    role: "primary-author",
    firstName: words[0],
    middleName: words.length > 2 ? words.slice(1, -1).join(" ") : undefined,
    lastName: words.length > 1 ? words[words.length - 1] : "",
  };
}

export function projectCollaborators(project: WritingProject) {
  if (project.collaborators?.length) return project.collaborators;
  const legacy = legacyCollaborator(project.author);
  return legacy ? [legacy] : [];
}

export function primaryCredit(collaborators: WritingCollaborator[]) {
  return collaborators.find((item) => item.role === "primary-author")
    ?? collaborators.find((item) => item.role === "co-author")
    ?? collaborators[0];
}
