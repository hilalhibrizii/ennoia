use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;
use serde_json::Value;
use std::io::Read;
use std::time::Duration;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DictMeaning {
    pub part_of_speech: String,
    pub terms: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DictLookupResult {
    pub query: String,
    pub detected_lang: String,
    pub target_lang: String,
    pub translation: String,
    pub source_phonetic: String,
    pub target_phonetic: String,
    pub ipa: String,
    pub definition: String,
    pub example: String,
    pub meanings: Vec<DictMeaning>,
}

pub fn detect_script_lang(text: &str) -> Option<&'static str> {
    let mut ja_kana = 0usize;
    let mut ko_hangul = 0usize;
    let mut ar_chars = 0usize;
    let mut zh_han = 0usize;
    let mut ru_cyr = 0usize;
    let mut th_chars = 0usize;

    for ch in text.chars() {
        let u = ch as u32;
        if (0x3040..=0x30FF).contains(&u) {
            ja_kana += 1;
        } else if (0xAC00..=0xD7AF).contains(&u) || (0x1100..=0x11FF).contains(&u) {
            ko_hangul += 1;
        } else if (0x0600..=0x06FF).contains(&u) {
            ar_chars += 1;
        } else if (0x4E00..=0x9FFF).contains(&u) {
            zh_han += 1;
        } else if (0x0400..=0x04FF).contains(&u) {
            ru_cyr += 1;
        } else if (0x0E00..=0x0E7F).contains(&u) {
            th_chars += 1;
        }
    }

    if ja_kana > 0 {
        return Some("ja");
    }
    if ko_hangul > 0 {
        return Some("ko");
    }
    if ar_chars > 0 {
        return Some("ar");
    }
    if th_chars > 0 {
        return Some("th");
    }
    if ru_cyr > 0 {
        return Some("ru");
    }
    if zh_han > 0 {
        return Some("zh-CN");
    }
    None
}

fn http_agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(6))
        .timeout_read(Duration::from_secs(10))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Ennoia/0.2")
        .build()
}

fn fetch_english_ipa(agent: &ureq::Agent, word: &str) -> (String, String, String) {
    let clean = word.trim();
    if clean.is_empty() || clean.contains(' ') || clean.len() > 40 {
        return (String::new(), String::new(), String::new());
    }
    let url = format!(
        "https://api.dictionaryapi.dev/api/v2/entries/en/{}",
        urlencoding::encode(clean)
    );
    let resp = match agent.get(&url).call() {
        Ok(r) => r,
        Err(_) => return (String::new(), String::new(), String::new()),
    };
    let val: Value = match resp.into_json() {
        Ok(v) => v,
        Err(_) => return (String::new(), String::new(), String::new()),
    };
    let entry = match val.as_array().and_then(|a| a.first()) {
        Some(e) => e,
        None => return (String::new(), String::new(), String::new()),
    };
    let mut ipa = entry
        .get("phonetic")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if ipa.is_empty() {
        if let Some(arr) = entry.get("phonetics").and_then(|v| v.as_array()) {
            for p in arr {
                if let Some(t) = p.get("text").and_then(|v| v.as_str()) {
                    if !t.trim().is_empty() {
                        ipa = t.trim().to_string();
                        break;
                    }
                }
            }
        }
    }
    let mut def = String::new();
    let mut ex = String::new();
    if let Some(meanings) = entry.get("meanings").and_then(|v| v.as_array()) {
        for m in meanings {
            if let Some(defs) = m.get("definitions").and_then(|v| v.as_array()) {
                for d in defs {
                    if def.is_empty() {
                        if let Some(s) = d.get("definition").and_then(|v| v.as_str()) {
                            def = s.trim().to_string();
                        }
                    }
                    if ex.is_empty() {
                        if let Some(s) = d.get("example").and_then(|v| v.as_str()) {
                            ex = s.trim().to_string();
                        }
                    }
                    if !def.is_empty() && !ex.is_empty() {
                        break;
                    }
                }
            }
        }
    }
    (ipa, def, ex)
}

pub fn lookup(query: &str, source_lang: &str, target_lang: &str) -> Result<DictLookupResult, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Err("Teks kosong".to_string());
    }
    let sl = if source_lang.trim().is_empty() {
        "auto"
    } else {
        source_lang.trim()
    };
    let tl = if target_lang.trim().is_empty() {
        "id"
    } else {
        target_lang.trim()
    };

    let agent = http_agent();
    let url = format!(
        "https://translate.googleapis.com/translate_a/single?client=gtx&sl={}&tl={}&dt=t&dt=rm&dt=bd&q={}",
        urlencoding::encode(sl),
        urlencoding::encode(tl),
        urlencoding::encode(trimmed)
    );

    let resp = agent
        .get(&url)
        .call()
        .map_err(|e| format!("Gagal menghubungi layanan kamus: {e}"))?;
    let val: Value = resp
        .into_json()
        .map_err(|e| format!("Respons kamus tidak valid: {e}"))?;

    let mut translation = String::new();
    let mut target_phonetic = String::new();
    let mut source_phonetic = String::new();

    if let Some(sentences) = val.get(0).and_then(|v| v.as_array()) {
        for item in sentences {
            if let Some(arr) = item.as_array() {
                if let Some(t) = arr.first().and_then(|v| v.as_str()) {
                    translation.push_str(t);
                }
                if target_phonetic.is_empty() {
                    if let Some(p) = arr.get(2).and_then(|v| v.as_str()) {
                        if !p.trim().is_empty() {
                            target_phonetic = p.trim().to_string();
                        }
                    }
                }
                if source_phonetic.is_empty() {
                    if let Some(p) = arr.get(3).and_then(|v| v.as_str()) {
                        if !p.trim().is_empty() {
                            source_phonetic = p.trim().to_string();
                        }
                    }
                }
            }
        }
    }

    let detected_lang = val
        .get(2)
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| detect_script_lang(trimmed).map(|s| s.to_string()))
        .unwrap_or_else(|| {
            if sl == "auto" {
                "en".to_string()
            } else {
                sl.to_string()
            }
        });

    let mut meanings: Vec<DictMeaning> = Vec::new();
    if let Some(bd) = val.get(1).and_then(|v| v.as_array()) {
        for group in bd.iter().take(4) {
            if let Some(g) = group.as_array() {
                let pos = g
                    .first()
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let terms: Vec<String> = g
                    .get(1)
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|v| v.as_str().map(|s| s.trim().to_string()))
                            .filter(|s| !s.is_empty())
                            .take(6)
                            .collect()
                    })
                    .unwrap_or_default();
                if !terms.is_empty() {
                    meanings.push(DictMeaning {
                        part_of_speech: pos,
                        terms,
                    });
                }
            }
        }
    }

    let (ipa, definition, example) = if detected_lang.starts_with("en") {
        fetch_english_ipa(&agent, trimmed)
    } else if tl.starts_with("en") {
        fetch_english_ipa(&agent, &translation)
    } else {
        (String::new(), String::new(), String::new())
    };

    Ok(DictLookupResult {
        query: trimmed.to_string(),
        detected_lang,
        target_lang: tl.to_string(),
        translation: translation.trim().to_string(),
        source_phonetic,
        target_phonetic,
        ipa,
        definition,
        example,
        meanings,
    })
}

pub fn tts_audio(text: &str, lang: &str, slow: bool) -> Result<String, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("Teks kosong".to_string());
    }
    let snippet: String = trimmed.chars().take(190).collect();
    let tl = if lang.trim().is_empty() {
        detect_script_lang(&snippet).unwrap_or("id")
    } else {
        lang.trim()
    };
    let speed = if slow { "0.35" } else { "1" };
    let url = format!(
        "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl={}&ttsspeed={}&q={}",
        urlencoding::encode(tl),
        speed,
        urlencoding::encode(&snippet)
    );
    let agent = http_agent();
    let resp = agent
        .get(&url)
        .call()
        .map_err(|e| format!("Gagal memuat audio pelafalan: {e}"))?;
    let mut bytes: Vec<u8> = Vec::new();
    resp.into_reader()
        .take(512 * 1024)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("Gagal membaca audio: {e}"))?;
    if bytes.is_empty() {
        return Err("Audio pelafalan kosong".to_string());
    }
    Ok(format!("data:audio/mpeg;base64,{}", STANDARD.encode(bytes)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_non_latin_scripts_accurately() {
        assert_eq!(detect_script_lang("こんにちは"), Some("ja"));
        assert_eq!(detect_script_lang("안녕하세요"), Some("ko"));
        assert_eq!(detect_script_lang("مرحبا بالعالم"), Some("ar"));
        assert_eq!(detect_script_lang("你好世界"), Some("zh-CN"));
        assert_eq!(detect_script_lang("Привет"), Some("ru"));
        assert_eq!(detect_script_lang("สวัสดี"), Some("th"));
        assert_eq!(detect_script_lang("Selamat pagi"), None);
    }
}
