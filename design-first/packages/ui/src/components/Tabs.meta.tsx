import { expect, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { TabsContent, TabsList, type TabsProps, TabsTrigger } from "./Tabs.tsx";

const onValueChange = fn();

const children = (
  <>
    <TabsList aria-label="Destinations">
      <TabsTrigger value="web">Web</TabsTrigger>
      <TabsTrigger value="ios">iOS</TabsTrigger>
      <TabsTrigger value="android">Android</TabsTrigger>
    </TabsList>
    <TabsContent value="web">Production web deployment</TabsContent>
    <TabsContent value="ios">TestFlight iOS build</TabsContent>
    <TabsContent value="android">Google Play testing track</TabsContent>
  </>
);

export const meta: ComponentMeta<TabsProps> = {
  args: { defaultValue: "web", onValueChange, children },
  examples: {
    Segmented: { variant: "segmented" },
    Vertical: { orientation: "vertical" },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onValueChange.mockClear();
      const canvas = within(canvasElement);
      const webTab = canvas.getByRole("tab", { name: "Web" });
      const iosTab = canvas.getByRole("tab", { name: "iOS" });
      await expect(webTab.getAttribute("aria-selected")).toBe("true");
      await expect(canvas.getByRole("tabpanel").textContent).toBe("Production web deployment");
      webTab.focus();
      await userEvent.keyboard("{ArrowRight}");
      await expect(iosTab.getAttribute("aria-selected")).toBe("true");
      await expect(canvas.getByRole("tabpanel").textContent).toBe("TestFlight iOS build");
      await userEvent.keyboard("{End}");
      await expect(canvas.getByRole("tab", { name: "Android" }).getAttribute("aria-selected")).toBe("true");
      await userEvent.keyboard("{Home}");
      await expect(webTab.getAttribute("aria-selected")).toBe("true");
      await expect(onValueChange.mock.calls).toEqual([["ios"], ["android"], ["web"]]);
    },
  },
};
