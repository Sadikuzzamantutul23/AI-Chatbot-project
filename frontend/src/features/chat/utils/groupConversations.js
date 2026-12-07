export default function groupConversations(conversations) {
  const now = new Date();
  const today = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  const weekStart = new Date(today);
  weekStart.setDate(today.getDate() - 7);

  const pinnedChats = conversations.filter(
    (chat) => chat.is_pinned
  );

  const unpinnedChats = conversations.filter(
    (chat) => !chat.is_pinned
  );

  const groups = [];

  if (pinnedChats.length) {
    groups.push({
      label: "Pinned",
      chats: pinnedChats,
    });
  }

  const dateGroups = [
    "Today",
    "Yesterday",
    "Previous 7 days",
    "Earlier",
  ].map((label) => ({
    label,
    chats: [],
  }));

  unpinnedChats.forEach((chat) => {
    const date = new Date(
      chat.updated_at || chat.created_at || chat.createdAt || 0
    );

    const day = Number.isNaN(date.getTime())
      ? null
      : new Date(
          date.getFullYear(),
          date.getMonth(),
          date.getDate()
        );

    const label =
      day?.getTime() === today.getTime()
        ? "Today"
        : day?.getTime() === yesterday.getTime()
          ? "Yesterday"
          : day && day >= weekStart
            ? "Previous 7 days"
            : "Earlier";

    dateGroups.find(
      (group) => group.label === label
    ).chats.push(chat);
  });

  groups.push(
    ...dateGroups.filter((group) => group.chats.length)
  );

  return groups;
}

