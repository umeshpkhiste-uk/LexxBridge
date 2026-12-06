/** The file types the documents, message-attachments and post-attachments
 * buckets accept. The pickers offered any file, and anything else (audio,
 * video, .eml…) failed on upload with "Something went wrong". */
export const UPLOAD_FILE_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  "image/*",
  "application/zip",
];
