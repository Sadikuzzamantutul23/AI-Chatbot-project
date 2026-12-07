
import axios from "axios";

export const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    "http://localhost:8000",
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 120000,
});

// Authentication token
export function setAuthToken(token) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

// Request interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("chat_token");

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error),
);

// Convert API errors into friendly messages
export function getApiError(error) {
  if (!error) {
    return "Something went wrong. Please try again.";
  }

  if (axios.isCancel(error)) {
    return "Request was cancelled.";
  }

  if (error.code === "ECONNABORTED") {
    return "Request timed out. Please try again.";
  }

  if (!error.response) {
    return "Unable to connect to the server. Check your internet connection.";
  }

  const status = error.response.status;
  const detail = error.response.data?.detail;

  switch (status) {
    case 400:
      return detail || "Invalid request. Please check your input.";

    case 401:
      return "Your session has expired. Please log in again.";

    case 403:
      return "You don't have permission to perform this action.";

    case 404:
      return "The requested resource was not found.";

    case 409:
      return detail || "This action conflicts with existing data.";

    case 422:
      return detail || "Please check the information you entered.";

    case 429:
      return "Too many requests. Please wait a moment and try again.";

    case 500:
      return "Server error. Please try again later.";

    case 502:
    case 503:
    case 504:
      return "The server is temporarily unavailable. Please try again.";

    default:
      return detail || "Something went wrong. Please try again.";
  }
}

// Response interceptor
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error.response?.status === 401 &&
      localStorage.getItem("chat_token")
    ) {
      localStorage.removeItem("chat_token");
      setAuthToken(null);

      window.dispatchEvent(
        new Event("chat:auth-expired"),
      );
    }

    return Promise.reject(error);
  },
);
