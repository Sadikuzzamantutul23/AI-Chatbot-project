
import { jsPDF } from "jspdf";

export function exportChatAsTxt(conversation, messages) {
  if (!conversation || !messages?.length) return;

  const content = [
    conversation.title,
    "=".repeat(conversation.title.length),
    "",
    ...messages.map((message) => {
      const role =
        message.role === "user" ? "You" : "AI Assistant";

      return `${role}:\n${message.content}\n`;
    }),
  ].join("\n");

  const blob = new Blob([content], {
    type: "text/plain;charset=utf-8",
  });

  downloadFile(blob, `${conversation.title || "chat"}.txt`);
}

export function exportChatAsPdf(conversation, messages) {
  if (!conversation || !messages?.length) return;

  const pdf = new jsPDF();
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  const margin = 15;
  const maxWidth = pageWidth - margin * 2;
  const lineHeight = 6;

  let y = 20;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text(
    pdf.splitTextToSize(conversation.title || "Chat", maxWidth),
    margin,
    y
  );

  y += 15;

  messages.forEach((message) => {
    const isUser = message.role === "user";
    const role = isUser ? "You" : "AI Assistant";

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);

    if (y > pageHeight - margin) {
      pdf.addPage();
      y = margin;
    }

    pdf.text(role, margin, y);
    y += 7;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);

    const lines = pdf.splitTextToSize(
      message.content || "",
      maxWidth
    );

    lines.forEach((line) => {
      if (y > pageHeight - margin) {
        pdf.addPage();
        y = margin;
      }

      pdf.text(line, margin, y);
      y += lineHeight;
    });

    y += 7;
  });

  pdf.save(`${conversation.title || "chat"}.pdf`);
}

function downloadFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();

  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}


export function exportChatAsMarkdown(conversation, messages) {
  if (!conversation || !messages?.length) return;

  const content = [
    `# ${conversation.title || "New Chat"}`,
    "",
    ...messages.flatMap((message) => {
      const role =
        message.role === "user" ? "You" : "AI Assistant";

      return [
        `## ${role}`,
        "",
        message.content || "",
        "",
        "---",
        "",
      ];
    }),
  ].join("\n");

  const blob = new Blob([content], {
    type: "text/markdown;charset=utf-8",
  });

  downloadFile(
    blob,
    `${conversation.title || "chat"}.md`
  );
}
