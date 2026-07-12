import type Anthropic from "@anthropic-ai/sdk";

const CALENDAR_API = "https://www.googleapis.com/calendar/v3";

export const CALENDAR_TOOLS: Anthropic.Tool[] = [
  {
    name: "create_event",
    description: "Create a new event on the user's primary Google Calendar.",
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string", description: "Event title." },
        description: { type: "string", description: "Optional event description." },
        location: { type: "string", description: "Optional event location." },
        startDateTime: {
          type: "string",
          description: "Start time as an ISO 8601 datetime with UTC offset, e.g. 2026-07-13T12:00:00+05:30.",
        },
        endDateTime: {
          type: "string",
          description: "End time as an ISO 8601 datetime with UTC offset, e.g. 2026-07-13T13:00:00+05:30.",
        },
        timeZone: { type: "string", description: "IANA timezone, e.g. Asia/Kolkata." },
      },
      required: ["summary", "startDateTime", "endDateTime", "timeZone"],
    },
  },
  {
    name: "list_events",
    description:
      "List upcoming events on the primary calendar within an optional time range, optionally filtered by a text query. Use this to find an event's id before updating or deleting it.",
    input_schema: {
      type: "object",
      properties: {
        timeMin: { type: "string", description: "ISO 8601 lower bound (inclusive)." },
        timeMax: { type: "string", description: "ISO 8601 upper bound (exclusive)." },
        query: { type: "string", description: "Free-text search over event fields." },
        maxResults: { type: "number", description: "Max events to return. Default 10." },
      },
      required: [],
    },
  },
  {
    name: "update_event",
    description: "Update fields on an existing event. Only provided fields are changed.",
    input_schema: {
      type: "object",
      properties: {
        eventId: { type: "string", description: "The event id, from list_events." },
        summary: { type: "string" },
        description: { type: "string" },
        location: { type: "string" },
        startDateTime: { type: "string", description: "ISO 8601 datetime with UTC offset." },
        endDateTime: { type: "string", description: "ISO 8601 datetime with UTC offset." },
        timeZone: { type: "string", description: "IANA timezone, required if start/end are changed." },
      },
      required: ["eventId"],
    },
  },
  {
    name: "delete_event",
    description: "Delete/cancel an event from the primary calendar.",
    input_schema: {
      type: "object",
      properties: {
        eventId: { type: "string", description: "The event id, from list_events." },
      },
      required: ["eventId"],
    },
  },
];

interface ToolResult {
  text: string;
  isError: boolean;
}

async function calendarFetch(
  accessToken: string,
  path: string,
  init: RequestInit = {}
): Promise<ToolResult> {
  const res = await fetch(`${CALENDAR_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });

  const bodyText = await res.text();
  if (!res.ok) {
    console.error(`Calendar API error (${res.status}) on ${path}:`, bodyText);
    return { text: `Google Calendar API error (${res.status}): ${bodyText}`, isError: true };
  }
  return { text: bodyText || "OK", isError: false };
}

export async function executeCalendarTool(
  name: string,
  input: Record<string, unknown>,
  accessToken: string
): Promise<ToolResult> {
  switch (name) {
    case "create_event": {
      const { summary, description, location, startDateTime, endDateTime, timeZone } = input as {
        summary: string;
        description?: string;
        location?: string;
        startDateTime: string;
        endDateTime: string;
        timeZone: string;
      };
      return calendarFetch(accessToken, "/calendars/primary/events", {
        method: "POST",
        body: JSON.stringify({
          summary,
          description,
          location,
          start: { dateTime: startDateTime, timeZone },
          end: { dateTime: endDateTime, timeZone },
        }),
      });
    }

    case "list_events": {
      const { timeMin, timeMax, query, maxResults } = input as {
        timeMin?: string;
        timeMax?: string;
        query?: string;
        maxResults?: number;
      };
      const params = new URLSearchParams({
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: String(maxResults ?? 10),
      });
      if (timeMin) params.set("timeMin", timeMin);
      if (timeMax) params.set("timeMax", timeMax);
      if (query) params.set("q", query);
      return calendarFetch(accessToken, `/calendars/primary/events?${params.toString()}`);
    }

    case "update_event": {
      const { eventId, summary, description, location, startDateTime, endDateTime, timeZone } = input as {
        eventId: string;
        summary?: string;
        description?: string;
        location?: string;
        startDateTime?: string;
        endDateTime?: string;
        timeZone?: string;
      };
      const body: Record<string, unknown> = {};
      if (summary !== undefined) body.summary = summary;
      if (description !== undefined) body.description = description;
      if (location !== undefined) body.location = location;
      if (startDateTime !== undefined) body.start = { dateTime: startDateTime, timeZone };
      if (endDateTime !== undefined) body.end = { dateTime: endDateTime, timeZone };
      return calendarFetch(accessToken, `/calendars/primary/events/${encodeURIComponent(eventId)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
    }

    case "delete_event": {
      const { eventId } = input as { eventId: string };
      return calendarFetch(accessToken, `/calendars/primary/events/${encodeURIComponent(eventId)}`, {
        method: "DELETE",
      });
    }

    default:
      return { text: `Unknown tool: ${name}`, isError: true };
  }
}
