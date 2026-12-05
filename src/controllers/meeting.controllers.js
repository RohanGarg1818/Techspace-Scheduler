import { v4 as uuidv4 } from "uuid";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import {
  ErrorCodeEnum,
  TeamTypeEnum,
  MeetingTypeEnum,
  MeetingColorEnum,
  MeetingStatusEnum,
  MeetingAudienceEnum,
} from "../utils/constants.js";
import { assertOwnerOrRole, assertTeamScope } from "../utils/access.js";
import { RULES } from "../config/permissions.js";
import {
  isEndTimeAfterStartTime,
  findMeetingClashes,
} from "../utils/meetingUtils.js";
import {
  assertCanCreateAudience,
  filterMeetingsByAudience,
} from "../utils/audienceUtils.js";
import db from "../db/index.js";

/**
 * GET /api/v1/meetings
 * Query params: from (req), to (req), type, teamId, status, audience
 */
export const getMeetings = asyncHandler(async (req, res) => {
  const { from, to, type, teamId, status, audience } = req.query;

  const fromDate = new Date(from);
  const toDate = new Date(to);

  if (fromDate > toDate) {
    throw new ApiError(
      400,
      ErrorCodeEnum.VALIDATION_ERROR,
      "'from' date must be on or before 'to' date",
    );
  }

  const diffDays = Math.ceil((toDate - fromDate) / (1000 * 60 * 60 * 24));
  if (diffDays > 62) {
    throw new ApiError(
      400,
      ErrorCodeEnum.VALIDATION_ERROR,
      "Date range cannot exceed 62 days",
    );
  }

  let meetings = await db.getAllMeetings();

  // Date range filter
  meetings = meetings.filter((m) => m.date >= from && m.date <= to);

  // Type filter (ob, core, subclub)
  if (type) {
    meetings = meetings.filter((m) => m.type === type);
  }

  // Team filter
  if (teamId) {
    meetings = meetings.filter((m) => m.team && m.team.id === teamId);
  }

  // Audience filter
  if (audience) {
    meetings = meetings.filter((m) => m.audience === audience);
  }

  // Status filter: cancelled meetings are hidden unless status=cancelled or status=all
  if (status === MeetingStatusEnum.CANCELLED) {
    meetings = meetings.filter((m) => m.status === MeetingStatusEnum.CANCELLED);
  } else if (status === "all") {
    // Return all meetings
  } else {
    // Default: show only scheduled meetings
    meetings = meetings.filter((m) => m.status === MeetingStatusEnum.SCHEDULED);
  }

  // Filter by audience visibility
  meetings = filterMeetingsByAudience(meetings, req.user);

  // Sort by date and startTime ascending
  meetings.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime),
  );

  res.status(200).json(
    new ApiResponse(
      200,
      {
        items: meetings,
      },
      "Meetings fetched successfully",
    ),
  );
});

/**
 * GET /api/v1/meetings/:id
 */
export const getMeetingById = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const meeting = await db.getMeetingById(id);
  if (!meeting) {
    throw new ApiError(404, ErrorCodeEnum.NOT_FOUND, "Meeting not found");
  }

  res
    .status(200)
    .json(new ApiResponse(200, meeting, "Meeting fetched successfully"));
});

/**
 * POST /api/v1/meetings/check-clash
 * Live check for clashes without saving
 */
export const checkMeetingClash = asyncHandler(async (req, res) => {
  const { date, startTime, endTime, excludeMeetingId } = req.body;

  // Format already validated by checkClashValidator; only check the cross-field rule
  if (!isEndTimeAfterStartTime(startTime, endTime)) {
    throw new ApiError(
      400,
      ErrorCodeEnum.VALIDATION_ERROR,
      "endTime must be after startTime",
    );
  }

  const clashes = await findMeetingClashes({
    date,
    startTime,
    endTime,
    excludeMeetingId: excludeMeetingId || null,
  });

  res.status(200).json(
    new ApiResponse(
      200,
      {
        hasClash: clashes.length > 0,
        clashes,
      },
      "Clash check completed",
    ),
  );
});

/**
 * POST /api/v1/meetings (OB, Faculty, Executive or team_lead)
 */
export const createMeeting = asyncHandler(async (req, res) => {
  const {
    topic,
    date,
    startTime,
    endTime,
    teamId,
    audience,
    note,
    location,
    link,
  } = req.body;

  if (!isEndTimeAfterStartTime(startTime, endTime)) {
    throw new ApiError(
      400,
      ErrorCodeEnum.VALIDATION_ERROR,
      "endTime must be after startTime",
    );
  }

  // Validate audience permissions
  assertCanCreateAudience(req.user, audience, teamId);

  // For team_specific audience, validate team access
  if (audience === MeetingAudienceEnum.TEAM_SPECIFIC) {
    assertTeamScope(req.user, "meetings", teamId);
  }

  // Resolve team, type, and color
  let meetingType;
  let meetingColor;
  let teamObj = null;

  if (teamId) {
    const team = await db.getTeamById(teamId);
    if (!team) {
      throw new ApiError(404, ErrorCodeEnum.NOT_FOUND, "Team not found");
    }

    meetingType = team.type;
    meetingColor =
      team.type === TeamTypeEnum.CORE
        ? MeetingColorEnum.CORE
        : MeetingColorEnum.SUBCLUB;
    teamObj = { id: team.id, name: team.name };
  } else {
    meetingType = MeetingTypeEnum.OB;
    meetingColor = MeetingColorEnum.OB;
  }

  // Clash check unless acknowledged or forced
  if (req.query.acknowledgeClash !== "true" && req.query.force !== "true") {
    const regularClashes = await findMeetingClashes({
      date,
      startTime,
      endTime,
    });

    const { tentativeClashes } = await db
      .getAllTentativeMeetings()
      .then((tentatives) => {
        const overlapping = tentatives.filter((tm) => {
          if (tm.status !== "scheduled") {
            return false;
          }
          if (date < tm.startDate || date > tm.endDate) {
            return false;
          }
          if (tm.startTime && tm.endTime) {
            return startTime < tm.endTime && endTime > tm.startTime;
          }
          return true;
        });
        return { tentativeClashes: overlapping };
      });

    const totalClashes = regularClashes.length + tentativeClashes.length;
    if (totalClashes > 0) {
      throw new ApiError(
        409,
        ErrorCodeEnum.MEETING_CLASH,
        `This meeting overlaps with ${regularClashes.length} regular meeting(s) and ${tentativeClashes.length} tentative meeting(s). Use ?force=true to save anyway.`,
        {
          regularClashes,
          tentativeClashes,
          hint: "Add ?force=true query parameter to save despite overlaps",
        },
      );
    }
  }

  const newMeeting = {
    id: uuidv4(),
    type: meetingType,
    color: meetingColor,
    team: teamObj,
    topic: topic.trim(),
    date,
    startTime,
    endTime,
    audience,
    note: note ? note.trim() : null,
    location: location ? location.trim() : null,
    link: link ? link.trim() : null,
    createdBy: { id: req.user.id, name: req.user.name },
    status: MeetingStatusEnum.SCHEDULED,
  };

  await db.createMeeting(newMeeting);

  res
    .status(201)
    .json(new ApiResponse(201, newMeeting, "Meeting created successfully"));
});

/**
 * PATCH /api/v1/meetings/:id (creator or OB)
 */
export const updateMeeting = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    topic,
    date,
    startTime,
    endTime,
    teamId,
    audience,
    note,
    location,
    link,
  } = req.body;

  const meeting = await db.getMeetingById(id);
  if (!meeting) {
    throw new ApiError(404, ErrorCodeEnum.NOT_FOUND, "Meeting not found");
  }

  assertOwnerOrRole(req.user, "meetings.update", meeting.createdBy?.id);

  if (
    meeting.status === MeetingStatusEnum.CANCELLED &&
    !RULES.meetings.allowEditCancelled
  ) {
    throw new ApiError(
      409,
      ErrorCodeEnum.CONFLICT,
      "Cannot edit a cancelled meeting",
    );
  }

  const hasUpdates = [
    topic,
    date,
    startTime,
    endTime,
    teamId,
    audience,
    note,
    location,
    link,
  ].some((field) => field !== undefined);

  if (!hasUpdates) {
    throw new ApiError(
      400,
      ErrorCodeEnum.VALIDATION_ERROR,
      "At least one field is required to update",
    );
  }

  const finalDate = date !== undefined ? date : meeting.date;
  const finalStartTime =
    startTime !== undefined ? startTime : meeting.startTime;
  const finalEndTime = endTime !== undefined ? endTime : meeting.endTime;
  const finalAudience = audience !== undefined ? audience : meeting.audience;
  const finalTeamId =
    teamId !== undefined ? teamId : meeting.team ? meeting.team.id : null;

  if (!isEndTimeAfterStartTime(finalStartTime, finalEndTime)) {
    throw new ApiError(
      400,
      ErrorCodeEnum.VALIDATION_ERROR,
      "endTime must be after startTime",
    );
  }

  // Validate audience if changed
  if (audience !== undefined) {
    assertCanCreateAudience(req.user, finalAudience, finalTeamId);
  }

  let teamUpdates = {};
  if (teamId !== undefined) {
    if (teamId === null) {
      if (finalAudience === MeetingAudienceEnum.TEAM_SPECIFIC) {
        throw new ApiError(
          400,
          ErrorCodeEnum.VALIDATION_ERROR,
          "Cannot set teamId to null for team_specific audience",
        );
      }
      teamUpdates = {
        team: null,
        type: MeetingTypeEnum.OB,
        color: MeetingColorEnum.OB,
      };
    } else {
      const team = await db.getTeamById(teamId);
      if (!team) {
        throw new ApiError(404, ErrorCodeEnum.NOT_FOUND, "Team not found");
      }

      if (finalAudience === MeetingAudienceEnum.TEAM_SPECIFIC) {
        assertTeamScope(req.user, "meetings", team.id);
      }

      teamUpdates = {
        team: { id: team.id, name: team.name },
        type: team.type,
        color:
          team.type === TeamTypeEnum.CORE
            ? MeetingColorEnum.CORE
            : MeetingColorEnum.SUBCLUB,
      };
    }
  }

  // Clash check unless acknowledged/forced, or unless date/time are unchanged
  const timeUnchanged =
    finalDate === meeting.date &&
    finalStartTime === meeting.startTime &&
    finalEndTime === meeting.endTime;

  if (
    !timeUnchanged &&
    req.query.acknowledgeClash !== "true" &&
    req.query.force !== "true"
  ) {
    const regularClashes = await findMeetingClashes({
      date: finalDate,
      startTime: finalStartTime,
      endTime: finalEndTime,
      excludeMeetingId: meeting.id,
    });

    const { tentativeClashes } = await db
      .getAllTentativeMeetings()
      .then((tentatives) => {
        const overlapping = tentatives.filter((tm) => {
          if (tm.status !== "scheduled") {
            return false;
          }
          if (finalDate < tm.startDate || finalDate > tm.endDate) {
            return false;
          }
          if (tm.startTime && tm.endTime) {
            return finalStartTime < tm.endTime && finalEndTime > tm.startTime;
          }
          return true;
        });
        return { tentativeClashes: overlapping };
      });

    const totalClashes = regularClashes.length + tentativeClashes.length;
    if (totalClashes > 0) {
      throw new ApiError(
        409,
        ErrorCodeEnum.MEETING_CLASH,
        `This meeting overlaps with ${regularClashes.length} regular meeting(s) and ${tentativeClashes.length} tentative meeting(s). Use ?force=true to update anyway.`,
        {
          regularClashes,
          tentativeClashes,
          hint: "Add ?force=true query parameter to update despite overlaps",
        },
      );
    }
  }

  const updates = {
    ...(topic !== undefined && { topic: topic.trim() }),
    date: finalDate,
    startTime: finalStartTime,
    endTime: finalEndTime,
    ...(audience !== undefined && { audience: finalAudience }),
    ...(note !== undefined && { note: note ? note.trim() : null }),
    ...(location !== undefined && {
      location: location ? location.trim() : null,
    }),
    ...(link !== undefined && { link: link ? link.trim() : null }),
    ...teamUpdates,
  };

  await db.updateMeeting(meeting.id, updates);

  const updatedMeeting = await db.getMeetingById(meeting.id);

  res
    .status(200)
    .json(new ApiResponse(200, updatedMeeting, "Meeting updated successfully"));
});

/**
 * POST /api/v1/meetings/:id/cancel (creator or OB)
 */
export const cancelMeeting = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const meeting = await db.getMeetingById(id);
  if (!meeting) {
    throw new ApiError(404, ErrorCodeEnum.NOT_FOUND, "Meeting not found");
  }

  assertOwnerOrRole(req.user, "meetings.cancel", meeting.createdBy?.id);

  if (meeting.status === MeetingStatusEnum.CANCELLED) {
    throw new ApiError(
      409,
      ErrorCodeEnum.CONFLICT,
      "Meeting is already cancelled",
    );
  }

  await db.updateMeeting(meeting.id, {
    status: MeetingStatusEnum.CANCELLED,
  });

  const updated = await db.getMeetingById(meeting.id);

  res
    .status(200)
    .json(new ApiResponse(200, updated, "Meeting cancelled successfully"));
});

/**
 * DELETE /api/v1/meetings/:id (OB only)
 * Hard deletes the meeting
 */
export const deleteMeeting = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const meeting = await db.getMeetingById(id);
  if (!meeting) {
    throw new ApiError(404, ErrorCodeEnum.NOT_FOUND, "Meeting not found");
  }

  await db.deleteMeeting(id);

  res.status(204).send();
});
