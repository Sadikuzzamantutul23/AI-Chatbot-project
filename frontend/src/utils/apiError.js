export default function apiError(error) {
  if (!error.response) {
    return "Could not reach the server. Check your connection and try again.";
  }

  const detail = error.response.data?.detail;

  if (Array.isArray(detail)) {
    return detail.map((item) => item.msg).join(" · ");
  }

  return detail || "Something went wrong. Please try again.";
}
