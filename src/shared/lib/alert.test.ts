import { Alert } from "react-native";
import { confirmAlert } from "./alert";

jest.mock("react-native", () => ({ Platform: { OS: "android" }, Alert: { alert: jest.fn() } }));
jest.mock("@/shared/i18n/instance", () => ({ t: (k: string) => k }));
jest.mock("./errors", () => ({ localizeMessage: (m: string) => m }));

const lastOptions = () => (Alert.alert as jest.Mock).mock.calls.at(-1)[3];

it("a tap outside on Android acts as Cancel", () => {
  const cancel = jest.fn();
  confirmAlert("t", "m", [{ text: "Not now", style: "cancel", onPress: cancel }, { text: "Share", onPress: jest.fn() }]);
  lastOptions().onDismiss();
  expect(cancel).toHaveBeenCalled();
});

it("or as the only button when there is just one", () => {
  const ok = jest.fn();
  confirmAlert("t", "m", [{ text: "OK", onPress: ok }]);
  lastOptions().onDismiss();
  expect(ok).toHaveBeenCalled();
});
