import { UserRolesEnum, MeetingAudienceEnum } from "./constants.js";
import { ApiError } from "./apiError.js";
import { ErrorCodeEnum } from "./constants.js";

/**
 * Get allowed audiences for a user role when creating meetings
 * @param {string} role - User role
 * @returns {string[]} - Array of allowed audience types
 */
export const getAllowedAudiencesForRole = (role) => {
  const { OB_ONLY, LEADS_ONLY, MEMBERS, TEAM_SPECIFIC } = MeetingAudienceEnum;

  switch (role) {
    case UserRolesEnum.OB:
    case UserRolesEnum.FACULTY:
      // OB and Faculty can create all types
      return [OB_ONLY, LEADS_ONLY, MEMBERS, TEAM_SPECIFIC];

    case UserRolesEnum.EXECUTIVE:
      // Executives can create leads meetings and team-specific meetings
      return [LEADS_ONLY, TEAM_SPECIFIC];

    case UserRolesEnum.TEAM_LEAD:
      // Team leads can only create team-specific meetings
      return [TEAM_SPECIFIC];

    case UserRolesEnum.MEMBER:
    default:
      // Members cannot create meetings
      return [];
  }
};

/**
 * Validate if user can create a meeting with given audience and team
 * @param {object} user - User object with role and teams
 * @param {string} audience - Meeting audience type
 * @param {string|null} teamId - Team ID (required for team_specific)
 */
export const assertCanCreateAudience = (user, audience, teamId) => {
  const allowedAudiences = getAllowedAudiencesForRole(user.role);

  if (!allowedAudiences.includes(audience)) {
    throw new ApiError(
      403,
      ErrorCodeEnum.FORBIDDEN,
      `Your role (${user.role}) cannot create meetings with audience '${audience}'`,
    );
  }

  // For team_specific, additional validation
  if (audience === MeetingAudienceEnum.TEAM_SPECIFIC) {
    if (!teamId) {
      throw new ApiError(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        "teamId is required for team_specific audience",
      );
    }
  }

  // For non-team_specific audiences, teamId should be null
  if (audience !== MeetingAudienceEnum.TEAM_SPECIFIC && teamId) {
    throw new ApiError(
      400,
      ErrorCodeEnum.VALIDATION_ERROR,
      `teamId must be null for '${audience}' audience type`,
    );
  }
};

/**
 * Check if user can view a meeting based on audience and team
 * @param {object} user - User object with role and teams
 * @param {string} audience - Meeting audience type
 * @param {string|null} teamId - Meeting team ID
 * @returns {boolean} - Whether user can view the meeting
 */
export const canViewMeeting = (user, audience, teamId) => {
  const { OB_ONLY, LEADS_ONLY, MEMBERS, TEAM_SPECIFIC } = MeetingAudienceEnum;

  // OB, Executive, Faculty can see everything
  if (
    [UserRolesEnum.OB, UserRolesEnum.EXECUTIVE, UserRolesEnum.FACULTY].includes(
      user.role,
    )
  ) {
    return true;
  }

  switch (audience) {
    case OB_ONLY:
      // Only OBs can see (but we already checked above)
      return user.role === UserRolesEnum.OB;

    case LEADS_ONLY:
      // Executives, leads, OBs can see
      return [
        UserRolesEnum.OB,
        UserRolesEnum.EXECUTIVE,
        UserRolesEnum.TEAM_LEAD,
      ].includes(user.role);

    case MEMBERS:
      // Everyone can see
      return true;

    case TEAM_SPECIFIC:
      // Check if user is member of the team
      if (!teamId) {
        return false;
      }
      return (
        Array.isArray(user.teams) && user.teams.some((t) => t.teamId === teamId)
      );

    default:
      return false;
  }
};

/**
 * Filter meetings array based on user's viewing permissions
 * @param {object[]} meetings - Array of meetings
 * @param {object} user - User object
 * @returns {object[]} - Filtered meetings
 */
export const filterMeetingsByAudience = (meetings, user) => {
  return meetings.filter((meeting) =>
    canViewMeeting(user, meeting.audience, meeting.team?.id),
  );
};
