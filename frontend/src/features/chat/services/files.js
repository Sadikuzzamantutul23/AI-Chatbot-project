import { api } from "../../../lib/api";

export async function listFiles() {
  const { data } = await api.get("/api/files");
  return data;
}

export async function uploadFile(file) {
  const body = new FormData();
  body.append("file", file);
  const { data } = await api.post("/api/files", body, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function deleteFile(fileId) {
  await api.delete(`/api/files/${fileId}`);
}

export async function downloadFile(fileId) {
  const { data } = await api.get(`/api/files/${fileId}/download`, {
    responseType: "blob",
  });
  return data;
}
