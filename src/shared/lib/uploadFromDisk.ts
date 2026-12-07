import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { UserFacingError } from "./errors";
import { supabase } from "./supabase";

/** Streams a (large) file straight from disk to Storage, instead of loading
 * it into memory as base64 like small images. */
export async function uploadFileFromDisk(bucket: string, path: string, uri: string, contentType: string, tooLargeMessage: string) {
  // uploadAsync doesn't exist on the web (posting a video there always
  // failed); the picked file is a blob: URL there, sent as is.
  if (Platform.OS === "web") {
    const { error } = await supabase.storage.from(bucket).upload(path, await (await fetch(uri)).blob(), { contentType });
    if (error && /exceeded|too large|maximum allowed size/i.test(error.message)) throw new UserFacingError(tooLargeMessage);
    if (error) throw new Error(error.message);
    return;
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const result = await FileSystem.uploadAsync(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, uri, {
    httpMethod: "POST",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "",
      "Content-Type": contentType,
      "x-upsert": "false",
    },
  });
  if (result.status < 200 || result.status >= 300) {
    const tooLarge = result.status === 413 || /too large|maximum allowed size/i.test(result.body);
    if (tooLarge) throw new UserFacingError(tooLargeMessage);
    throw new Error(`Upload failed (${result.status})`);
  }
}
