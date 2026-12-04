"use client";

import * as React from "react";
import { Monitor, Library, Layout, ListVideo, Tv, User } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { LucideIcon } from "lucide-react";
import { SCREENCLOUD } from "@/lib/screencloud-shared";

interface MenuItem {
  title: string;
  icon: LucideIcon;
  url: string;
  // ScreenCloud accounts manage content, playlists, channels and layouts in
  // ScreenCloud, so they only see the items marked here.
  screenCloud?: boolean;
}

interface NavigationGroup {
  title: string;
  items: MenuItem[];
}

const navigationGroups: NavigationGroup[] = [
  {
    title: "Platform",
    items: [
      {
        title: "Locations & Screens",
        url: "/screens",
        icon: Monitor,
        screenCloud: true,
      },
      {
        title: "Content Library",
        url: "/content",
        icon: Library,
      },
      {
        title: "Playlists",
        url: "/playlists",
        icon: ListVideo,
      },
      {
        title: "Channels",
        url: "/channels",
        icon: Tv,
      },
      {
        title: "Screen Layouts",
        url: "/layouts",
        icon: Layout,
      },
    ],
  },
  {
    title: "Settings",
    items: [
      {
        title: "My Account",
        url: "/account",
        icon: User,
        screenCloud: true,
      },
    ],
  },
];

export function AppSidebar({ extPartner }: { extPartner: string | null }) {
  const pathname = usePathname();
  const isScreenCloud = extPartner === SCREENCLOUD;
  const groups = isScreenCloud
    ? navigationGroups.map((g) => ({ ...g, items: g.items.filter((i) => i.screenCloud) }))
    : navigationGroups;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg">
              <div className="flex size-14 items-center justify-center shrink-0">
                <Image src="/cetv_logo.png" alt="CETV" width={56} height={56} className="rounded-lg object-contain" />
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.title}>
            <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild tooltip={item.title} isActive={pathname === item.url}>
                      <Link href={item.url}>
                        <item.icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  );
}
