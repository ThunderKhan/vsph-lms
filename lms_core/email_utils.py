# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

from hashlib import sha256
import json
import logging
import uuid

import requests
from email.utils import formataddr
from html import escape
from urllib.parse import urlparse

from botocore.exceptions import BotoCoreError, ClientError
from django.conf import settings
from rest_framework import status
from rest_framework.exceptions import APIException

from settings.ses_client import ses_client

logger = logging.getLogger(__name__)


class EmailDeliveryError(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "Email delivery failed. Please try again later."
    default_code = "email_delivery_failed"


def build_frontend_url(path: str, base_url: str | None = None) -> str:
    frontend_base = (
        base_url or getattr(settings, "FRONTEND_URL", "http://localhost:5173")
    ).rstrip("/")
    return f"{frontend_base}/{path.lstrip('/')}"


def _brand_palette() -> dict:
    return {
        "primary": "#2563eb",
        "accent": "#1e40af",
        "surface": "#ffffff",
        "border": "#e2e8f0",
        "muted": "#64748b",
        "background": "#f8fafc",
    }


def _render_outer_template(
    title_text, brand_html, palette, avatar, recipient, 
    body_content_html, cta_link, button_label, footer_text, no_reply_text, unique_id
):
    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{title_text}</title>
  <style>
    body {{ margin: 0; padding: 24px; background-color: #f8fafc; font-family: sans-serif; }}
    .card {{ background: #ffffff; border-radius: 24px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.06); border: 1px solid #e2e8f0; }}
  </style>
</head>
<body>
  <div style="max-width:600px;margin:0 auto;padding:20px 0;">
    <div class="card">
      <div style="background-color:#000000;padding:48px 40px;text-align:left;color:#ffffff;">
        {brand_html}
        <div style="font-size:36px;line-height:1.1;font-weight:800;letter-spacing:-0.02em;">{title_text}</div>
      </div>
      
      <div style="padding:40px;">
        <div style="display:table;width:100%;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:16px;padding:16px;margin-bottom:32px;">
          <div style="display:table-cell;width:48px;vertical-align:middle;">
             <div style="width:44px;height:44px;background-color:{palette["primary"]};border-radius:10px;color:#ffffff;text-align:center;line-height:44px;font-weight:700;font-size:18px;">{avatar}</div>
          </div>
          <div style="display:table-cell;padding-left:16px;vertical-align:middle;">
            <div style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;letter-spacing:0.05em;">Recipient</div>
            <div style="font-size:15px;color:#0f172a;font-weight:700;">{recipient}</div>
          </div>
        </div>

        {body_content_html}
        
        <div style="text-align:center;margin-bottom:40px;">
          <a href="{cta_link}" style="display:inline-block;background-color:#000000;color:#ffffff !important;padding:18px 48px;border-radius:12px;text-decoration:none;font-weight:700;font-size:16px;box-shadow:0 10px 15px rgba(0,0,0,0.15);">
             <span style="color:#ffffff !important;">{button_label}</span>
          </a>
        </div>

        <div style="border-top:1px solid #e2e8f0;padding-top:32px;margin-bottom:32px;">
          <div style="font-size:14px;color:#64748b;margin-bottom:12px;">{footer_text}</div>
          <div style="word-break:break-all;">
            <a href="{cta_link}" style="color:{palette["primary"]};font-size:13px;text-decoration:none;font-weight:600;">{cta_link}</a>
          </div>
        </div>

        <div style="background-color:#f1f5f9;border-left:4px solid {palette["primary"]};padding:20px;border-radius:12px;">
          <div style="font-size:11px;font-weight:800;color:{palette["primary"]};text-transform:uppercase;margin-bottom:6px;letter-spacing:0.05em;">Notice</div>
          <div style="font-size:13px;color:#475569;line-height:1.5;">{no_reply_text}</div>
          <div style="display:none;font-size:1px;color:#f1f5f9;">ID:{unique_id}</div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>"""


def _build_branded_email_context(
    *,
    title: str,
    intro: str,
    cta_label: str,
    cta_url: str,
    recipient_email: str,
    recipient_name: str | None = None,
    organization=None,
    footer_note: str,
    no_reply_note: str,
) -> dict:
    palette = _brand_palette()
    org_name = getattr(organization, "name", "") or "LMS"
    sender_name = escape(org_name)
    title_text = escape(title)
    intro_text = escape(intro)
    button_label = escape(cta_label)
    footer_text = escape(footer_note)
    no_reply_text = escape(no_reply_note)
    recipient = escape(recipient_name if recipient_name else recipient_email)
    cta_link = escape(cta_url, quote=True)
    avatar = escape((recipient_name or recipient_email)[:1].upper() if (recipient_name or recipient_email) else "U")
    unique_id = uuid.uuid4().hex[:8]
    brand_html = f'<div style="font-size:14px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;opacity:0.9;margin-bottom:12px;color:#ffffff;">{sender_name}</div>'

    return {
        "palette": palette,
        "brand_html": brand_html,
        "title_text": title_text,
        "intro_text": intro_text,
        "button_label": button_label,
        "footer_text": footer_text,
        "no_reply_text": no_reply_text,
        "recipient": recipient,
        "cta_link": cta_link,
        "avatar": avatar,
        "unique_id": unique_id,
    }


def render_branded_email(
    *,
    title: str,
    intro: str,
    cta_label: str,
    cta_url: str,
    recipient_email: str,
    recipient_name: str | None = None,
    organization=None,
    footer_note: str,
    no_reply_note: str = "This is an automated no-reply email. Please do not reply to this message.",
) -> str:
    ctx = _build_branded_email_context(
        title=title,
        intro=intro,
        cta_label=cta_label,
        cta_url=cta_url,
        recipient_email=recipient_email,
        recipient_name=recipient_name,
        organization=organization,
        footer_note=footer_note,
        no_reply_note=no_reply_note,
    )
    body_content_html = f'<div style="font-size:16px;line-height:1.6;color:#334155;margin-bottom:40px;">{ctx["intro_text"]}</div>'

    return _render_outer_template(
        ctx["title_text"], ctx["brand_html"], ctx["palette"], ctx["avatar"], ctx["recipient"],
        body_content_html, ctx["cta_link"], ctx["button_label"], ctx["footer_text"], ctx["no_reply_text"], ctx["unique_id"]
    )


def resolve_from_email(organization=None) -> str:
    # Always use the verified DEFAULT_FROM_EMAIL from settings
    # AWS SES requires sender address to be verified
    from_email = getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@lms.com")
    
    if organization:
        sender_name = getattr(organization, "name", "") or "LMS"
        return formataddr((sender_name, from_email))

    return from_email


def render_resend_password_reset_email(*, recipient_email: str, organization_name: str, reset_link: str) -> str:
    """CRM-branded credential email adapted from its first-party templates.

    Source: vsph-global/crm-vsph @ 0d316b56, backend/src/lib/email-templates.js.
    The only credential URL is the application's existing signed reset link.
    """
    parsed = urlparse(reset_link)
    if (any(ord(ch) <= 32 or ord(ch) == 127 for ch in reset_link)
            or parsed.scheme != "https" or parsed.netloc != "app.vsph.in"
            or parsed.path != "/lms/reset-password" or not parsed.query or parsed.fragment):
        raise ValueError("Invalid email destination")
    href = escape(reset_link, quote=True)
    account = escape(recipient_email)
    organization = escape(organization_name or "VSPH LMS")
    return f'''<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Reset your LMS password</title></head>
<body style="margin:0;padding:0;background:#ffffff;color:#334155;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background:#ffffff">
<tr><td bgcolor="#001B44" style="background:#001B44;padding:30px 20px;text-align:center">
<img src="https://app.vsph.in/vsph-logo-email.png" alt="VSPH" width="200" style="display:block;width:200px;max-width:100%;height:auto;border:0;margin:0 auto;color:#ffffff;font:700 22px Arial,Helvetica,sans-serif">
<p style="color:#ffffff;margin:10px 0 0;font:600 14px/1.5 Arial,Helvetica,sans-serif">Learning Management System</p>
</td></tr>
<tr><td style="padding:28px 24px;font:16px/1.65 Arial,Helvetica,sans-serif;overflow-wrap:anywhere;word-break:break-word">
<p style="margin:0 0 12px;color:#0069C8;font-size:14px;font-weight:700">Account security</p>
<h1 style="margin:0 0 20px;color:#00255A;font-size:28px;font-weight:700;line-height:1.25">Reset your password</h1>
<p style="margin:0 0 16px">We received a request to reset the password for your account with {organization}.</p>
<p style="margin:0 0 16px"><strong>Account:</strong> {account}</p>
<p style="margin:0 0 16px">Choose a new password using the button below.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td bgcolor="#00255A" style="background:#00255A;border-radius:4px"><a href="{href}" style="display:inline-block;border:1px solid #00255A;padding:12px 20px;color:#ffffff;font:600 16px/1.4 Arial,Helvetica,sans-serif;text-decoration:none">Reset password</a></td></tr></table>
<p style="margin:0 0 16px;color:#334155;font-size:14px;line-height:1.65">This link expires. If you did not request a password reset, you can safely ignore this email.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse"><tr><td style="border-top:1px solid #D5DEE7;padding-top:18px;color:#334155;font:14px/1.6 Arial,Helvetica,sans-serif">If the button doesn't work, copy and paste this link into your browser:<br><a href="{href}" style="color:#0069C8;text-decoration:underline;word-break:break-all;overflow-wrap:anywhere">{href}</a></td></tr></table>
</td></tr>
<tr><td bgcolor="#001B44" style="background:#001B44;padding:30px 20px;text-align:center;color:#bfcddd;font:13px/1.6 Arial,Helvetica,sans-serif"><p style="margin:0 0 8px;font-size:16px;font-weight:700;color:#ffffff">VSPH</p><p style="margin:0 0 6px">Innovation. Technology. People.</p><p style="margin:0 0 6px"><a href="https://vsph.in/" style="color:#9bc9ff;text-decoration:underline">vsph.in</a></p><p style="margin:0;font-size:12px">Automated account security message.</p></td></tr>
</table></body></html>'''



def ensure_email_recipients(recipients):
    """Pilot recipient boundary; no arbitrary mail outside approved test addresses."""
    if getattr(settings, "LMS_EMAIL_PROVIDER", "") == "resend":
        allowed = settings.LMS_PILOT_EMAIL_ALLOWED_RECIPIENTS
        if not recipients or any(address.casefold() not in allowed for address in recipients):
            raise EmailDeliveryError()


def _send_html_email_via_resend(*, source, subject, text_body, html_body, recipient_list, reply_to):
    ensure_email_recipients(recipient_list)
    payload = {"from": source, "to": recipient_list, "subject": subject, "text": text_body, "html": html_body}
    if reply_to:
        payload["reply_to"] = reply_to
    # Stable for a retry of the identical message; no plaintext token/address
    # in request headers. The call is bounded and never redirected or retried
    # to another provider. A 2xx + valid ID means accepted, not delivered.
    digest = sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    try:
        response = requests.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}",
                     "Idempotency-Key": f"lms/{digest}"},
            json=payload, timeout=(3, 5), allow_redirects=False,
        )
        if not 200 <= response.status_code < 300:
            raise EmailDeliveryError()
        message_id = str(uuid.UUID(response.json()["id"]))
    except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError):
        # Provider responses and exceptions may contain addresses, body or
        # credentials. Account endpoints must never expose/log those details.
        raise EmailDeliveryError() from None
    return {"MessageId": message_id}



def send_html_email_via_ses(
    *,
    subject: str,
    text_body: str,
    html_body: str,
    recipient_list: list[str],
    organization=None,
    reply_to: list[str] | None = None,
) -> dict:
    if getattr(settings, 'LMS_EMAIL_DISABLED', False):
        raise EmailDeliveryError('Email delivery is disabled in this pilot.')
    source = resolve_from_email(organization)
    reply_to_addresses = reply_to

    if reply_to_addresses is None and organization and getattr(organization, "contact_email", ""):
        reply_to_addresses = [organization.contact_email]

    if getattr(settings, "LMS_EMAIL_PROVIDER", "") == "resend":
        return _send_html_email_via_resend(
            source=source, subject=subject, text_body=text_body, html_body=html_body,
            recipient_list=recipient_list, reply_to=reply_to_addresses,
        )

    from unittest.mock import Mock
    from lms_core.settings import get_secret
    aws_key = get_secret("AWS_SES_ACCESS_KEY_ID", default=None)
    aws_secret = get_secret("AWS_SES_SECRET_ACCESS_KEY", default=None)
    is_mocked = isinstance(getattr(ses_client, "send_email", None), Mock)

    if not is_mocked and (not aws_key or not aws_secret):
        from django.core.mail import EmailMultiAlternatives
        try:
            logger.info("AWS SES credentials not found. Falling back to Django mail backend.")
            msg = EmailMultiAlternatives(
                subject=subject,
                body=text_body,
                from_email=source,
                to=recipient_list,
                reply_to=reply_to_addresses or [],
            )
            msg.attach_alternative(html_body, "text/html")
            msg.send()
            return {"MessageId": f"django-fallback-{uuid.uuid4()}"}
        except Exception as django_exc:
            logger.exception("Fallback Django email delivery failed")
            raise EmailDeliveryError(detail=str(django_exc))

    try:
        response = ses_client.send_email(
            Source=source,
            Destination={"ToAddresses": recipient_list},
            Message={
                "Subject": {"Data": subject, "Charset": "UTF-8"},
                "Body": {
                    "Text": {"Data": text_body, "Charset": "UTF-8"},
                    "Html": {"Data": html_body, "Charset": "UTF-8"},
                },
            },
            ReplyToAddresses=reply_to_addresses or [],
        )
        logger.info(
            "Sent SES email",
            extra={
                "message_id": response.get("MessageId"),
                "organization_id": getattr(organization, "id", None),
                "recipients": recipient_list,
                "source": source,
            },
        )
        return response
    except (ClientError, BotoCoreError) as exc:
        logger.exception(
            "SES email delivery failed",
            extra={
                "organization_id": getattr(organization, "id", None),
                "recipients": recipient_list,
                "source": source,
            },
        )
        error_message = getattr(exc, "response", {}).get("Error", {}).get("Message")
        raise EmailDeliveryError(detail=error_message or EmailDeliveryError.default_detail) from exc


def render_branded_assignment_email(
    *,
    title: str,
    intro: str,
    batch_name: str,
    start_date: str,
    end_date: str,
    courses: list[str],
    cta_label: str,
    cta_url: str,
    recipient_email: str,
    recipient_name: str | None = None,
    organization=None,
    footer_note: str,
    no_reply_note: str = "This is an automated no-reply email. Please do not reply to this message.",
) -> str:
    ctx = _build_branded_email_context(
        title=title,
        intro=intro,
        cta_label=cta_label,
        cta_url=cta_url,
        recipient_email=recipient_email,
        recipient_name=recipient_name,
        organization=organization,
        footer_note=footer_note,
        no_reply_note=no_reply_note,
    )

    batch_name_escaped = escape(batch_name)
    start_date_escaped = escape(start_date)
    end_date_escaped = escape(end_date)
    courses_html = "".join(f'<li style="margin-bottom:6px;">{escape(course)}</li>' for course in courses)

    courses_block = f"""
        <div style="margin-bottom:32px;">
          <div style="font-size:16px;font-weight:700;color:#0f172a;margin-bottom:12px;">Assigned Courses:</div>
          <ul style="margin:0;padding-left:20px;font-size:14px;color:#334155;line-height:1.6;">
            {courses_html}
          </ul>
        </div>
        """ if courses else ""

    body_content_html = f"""
        <div style="font-size:16px;line-height:1.6;color:#334155;margin-bottom:24px;">{ctx["intro_text"]}</div>
        
        <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:16px;padding:24px;margin-bottom:32px;">
          <div style="font-size:16px;font-weight:700;color:#0f172a;margin-bottom:16px;">Batch Details</div>
          <table style="width:100%;border-collapse:collapse;font-size:14px;color:#334155;">
            <tr>
              <td style="padding:6px 0;font-weight:600;width:120px;color:#64748b;">Batch Name:</td>
              <td style="padding:6px 0;font-weight:700;color:#0f172a;">{batch_name_escaped}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;font-weight:600;color:#64748b;">Start Date:</td>
              <td style="padding:6px 0;color:#334155;">{start_date_escaped}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;font-weight:600;color:#64748b;">End Date:</td>
              <td style="padding:6px 0;color:#334155;">{end_date_escaped}</td>
            </tr>
          </table>
        </div>

        {courses_block}
    """

    return _render_outer_template(
        ctx["title_text"], ctx["brand_html"], ctx["palette"], ctx["avatar"], ctx["recipient"],
        body_content_html, ctx["cta_link"], ctx["button_label"], ctx["footer_text"], ctx["no_reply_text"], ctx["unique_id"]
    )

def send_welcome_email(to_email: str, temp_password: str, org_name: str = "LMS"):
    """
    Send welcome email with temporary password via Resend.
    Falls back to console output if RESEND_API_KEY is not configured.
    """
    from django.conf import settings
    from lms_core.settings import get_secret

    resend_api_key = (
        getattr(settings, "RESEND_API_KEY", "")
        or get_secret("RESEND_API_KEY", default="")
    )
    frontend_base = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")

    # Plain-text fallback body
    text_body = (
        f"You have been invited to join {org_name}.\n\n"
        f"Email: {to_email}\n"
        f"Temporary Password: {temp_password}\n\n"
        f"Please log in and change your password immediately.\n"
        f"Login here: {frontend_base}/login\n"
    )

    # HTML body
    html_body = f"""
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Welcome to {escape(org_name)}</title>
      <style>
        body {{ margin: 0; padding: 24px; background-color: #f8fafc; font-family: sans-serif; }}
        .card {{ background: #ffffff; border-radius: 24px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.06); border: 1px solid #e2e8f0; }}
        .card-inner {{ padding: 40px; }}
        .brand {{ font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; opacity: 0.9; margin-bottom: 12px; color: #ffffff; }}
        .card-header {{ background-color: #000000; padding: 48px 40px; text-align: left; color: #ffffff; }}
        .card-body {{ padding: 40px; }}
        .title {{ font-size: 36px; line-height: 1.1; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 24px; }}
        .badge {{ display: inline-block; background-color: #f1f5f9; color: #2563eb; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; padding: 4px 12px; border-radius: 6px; margin-bottom: 24px; }}
        .info-box {{ background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; margin-bottom: 32px; }}
        .info-row {{ margin-bottom: 12px; }}
        .info-label {{ font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; }}
        .info-value {{ font-size: 15px; color: #0f172a; font-weight: 700; }}
        .cta-button {{ display: inline-block; background-color: #000000; color: #ffffff !important; padding: 18px 48px; border-radius: 12px; text-decoration: none; font-weight: 700; font-size: 16px; box-shadow: 0 10px 15px rgba(0,0,0,0.15); }}
        .footer {{ border-top: 1px solid #e2e8f0; padding-top: 32px; margin-bottom: 32px; }}
        .footer-text {{ font-size: 14px; color: #64748b; margin-bottom: 12px; }}
        .footer-link {{ color: #2563eb; font-size: 13px; text-decoration: none; font-weight: 600; }}
        .notice-box {{ background-color: #f1f5f9; border-left: 4px solid #2563eb; padding: 20px; border-radius: 12px; }}
        .notice-title {{ font-size: 11px; font-weight: 800; color: #2563eb; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 6px; }}
        .notice-text {{ font-size: 13px; color: #475569; line-height: 1.5; }}
      </style>
    </head>
    <body>
      <div style="max-width:600px;margin:0 auto;padding:20px 0;">
        <div class="card">
          <div class="card-inner">
            <div class="brand">VSPH LMS</div>
            <div class="title">Welcome to {escape(org_name)}</div>

            <div class="badge">New Account</div>

            <div class="info-box">
              <div class="info-row"><span class="info-label">Email:</span> {escape(to_email)}</div>
              <div class="info-row"><span class="info-label">Temporary Password:</span> {escape(temp_password)}</div>
            </div>

            <div style="text-align:center;margin-bottom:40px;">
              <a href="{escape(frontend_base + '/login', quote=True)}" class="cta-button">Login Now</a>
            </div>

            <div class="footer">
              <div class="footer-text">{escape("This is an automated no-reply email. Please do not reply to this message.")}</div>
              <div style="word-break:break-all;"><a href="{escape(frontend_base + '/login', quote=True)}" class="footer-link">{escape(frontend_base + '/login')}</a></div>
            </div>

            <div class="notice-box">
              <div class="notice-title">Notice</div>
              <div class="notice-text">{escape("Please change your password after your first login for security reasons.")}</div>
            </div>
          </div>
        </div>
      </div>
    </body>
    </html>
    """

    if not resend_api_key:
        # Dev fallback: print to console
        print("\n" + "="*60)
        print("WELCOME EMAIL (DEV MODE - RESEND_API_KEY not set)")
        print(f"To: {to_email}")
        print(f"Email: {to_email}")
        print(f"Temporary Password: {temp_password}")
        print(f"Login URL: {frontend_base}/login")
        print("="*60 + "\n")
        return {"messageId": "dev-mode-print"}

    if getattr(settings, "LMS_EMAIL_PROVIDER", "") == "resend":
        return send_html_email_via_ses(
            subject=f"Welcome to {org_name} - Your Login Credentials",
            text_body=text_body,
            html_body=html_body,
            recipient_list=[to_email],
        )

    try:
        response = requests.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {resend_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "from": f"LMS <no-reply@{get_secret('DOMAIN', default='localhost').strip()}>",
                "to": [to_email],
                "subject": f"Welcome to {org_name} - Your Login Credentials",
                "html": html_body,
                "text": text_body,
            },
            timeout=(3, 5),
            allow_redirects=False,
        )
        if not 200 <= response.status_code < 300:
            raise EmailDeliveryError()
        return {"MessageId": str(uuid.UUID(response.json()["id"]))}
    except EmailDeliveryError:
        raise
    except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError):
        logger.exception("Welcome email delivery failed")
        raise EmailDeliveryError() from None
