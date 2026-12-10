//! AI tests. They need the model files and some photos with faces, which are not in the
//! repository (the photos are of real people). Point FG_TEST_MODELS at a folder with the
//! three models and FG_TEST_FACES at a folder holding opencv_zoo's
//! `face_recognition_sface/example_outputs/demo.jpg`; without them the tests are skipped.
#![cfg(feature = "infer")]

use fg_core::ai::{
    self,
    infer::{FaceModels, SubjectModel},
};
use std::path::PathBuf;

fn env_dir(k: &str) -> Option<PathBuf> {
    let p = PathBuf::from(std::env::var_os(k)?);
    p.exists().then_some(p)
}

fn setup() -> Option<(PathBuf, image::RgbImage)> {
    let models = env_dir("FG_TEST_MODELS")?;
    let faces = env_dir("FG_TEST_FACES")?;
    let img = image::open(faces.join("demo.jpg")).ok()?.to_rgb8();
    Some((models, img))
}

#[test]
fn registry_is_consistent() {
    assert_eq!(ai::MODELS.len(), 3);
    assert!(ai::download_size() > 40_000_000 && ai::download_size() < 50_000_000);
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(ai::missing(dir.path()).len(), 3);
    assert!(ai::install(dir.path(), &ai::MODELS[0], b"not a model").is_err());
}

#[test]
fn finds_and_matches_faces() {
    let Some((models, img)) = setup() else {
        eprintln!("skipped: FG_TEST_MODELS / FG_TEST_FACES not set");
        return;
    };
    let m = FaceModels::load(&models).unwrap();
    let left = image::imageops::crop_imm(&img, 0, 0, 512, 512).to_image();
    let right = image::imageops::crop_imm(&img, 512, 0, 512, 512).to_image();
    let a = m.detect(&left).unwrap();
    assert_eq!(a.len(), 1, "{a:?}");
    let f = &a[0];
    // The green box drawn in the picture is about (248,83)–(387,255).
    assert!(
        (f.x - 248.0).abs() < 30.0 && (f.y - 83.0).abs() < 40.0,
        "{f:?}"
    );
    assert!((f.w - 139.0).abs() < 40.0, "{f:?}");
    let pa = m.print(&left, f).unwrap();
    assert!((ai::cosine(&pa, &pa) - 1.0).abs() < 1e-4);
    let b = m.detect(&right).unwrap();
    assert!(b.len() >= 4, "{}", b.len());
    let mut sims: Vec<(f32, f32)> = b
        .iter()
        .map(|g| (g.x, ai::cosine(&pa, &m.print(&right, g).unwrap())))
        .collect();
    sims.sort_by(|x, y| y.1.total_cmp(&x.1));
    eprintln!("{sims:?}");
    // The same man is the one at the far right (box near x=400 in the right half).
    assert!(
        sims[0].1 >= ai::SAME_PERSON && sims[0].0 > 350.0,
        "{sims:?}"
    );
    assert!(sims[1].1 < ai::SAME_PERSON, "{sims:?}");
}

#[test]
fn subject_mask() {
    let Some((models, img)) = setup() else {
        return;
    };
    let m = SubjectModel::load(&models).unwrap();
    let left = image::imageops::crop_imm(&img, 0, 0, 512, 512).to_image();
    let mask = m.mask(&left).unwrap();
    assert_eq!(mask.dimensions(), (512, 512));
    // The man's chest is subject; the sky in the top-left corner is not.
    assert!(
        mask.get_pixel(300, 400)[0] > 200,
        "{}",
        mask.get_pixel(300, 400)[0]
    );
    assert!(
        mask.get_pixel(30, 30)[0] < 50,
        "{}",
        mask.get_pixel(30, 30)[0]
    );
}

#[test]
fn groups_people_in_a_library() {
    let Some((models, img)) = setup() else {
        return;
    };
    let t = tempfile::tempdir().unwrap();
    let dir = t.path().join("photos");
    std::fs::create_dir_all(&dir).unwrap();
    image::imageops::crop_imm(&img, 0, 0, 512, 512)
        .to_image()
        .save(dir.join("a.jpg"))
        .unwrap();
    image::imageops::crop_imm(&img, 512, 0, 512, 512)
        .to_image()
        .save(dir.join("b.jpg"))
        .unwrap();
    let lib = fg_core::Library::open(t.path().join("data")).unwrap();
    lib.add_folder(dir.to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    assert_eq!(lib.faces_pending().unwrap(), 2);
    let m = FaceModels::load(&models).unwrap();
    let r = lib.scan_faces(&m, 10, &|| false).unwrap();
    assert_eq!((r.photos, r.left), (2, 0));
    assert!(r.faces >= 5);
    // The man in both photos becomes one person; nobody else appears twice.
    let people = lib.people().unwrap();
    assert_eq!(people.len(), 1, "{people:?}");
    let p = &people[0];
    assert_eq!(p.count, 2);
    assert_eq!(lib.person_items(p.id).unwrap().len(), 2);
    lib.rename_person(p.id, Some("  Sam ")).unwrap();
    assert_eq!(lib.person(p.id).unwrap().name.as_deref(), Some("Sam"));
    let jpg = lib.face_thumb(p.cover.unwrap(), 96).unwrap();
    assert_eq!(image::load_from_memory(&jpg).unwrap().width(), 96);

    // Nothing new to do; a rerun keeps the person.
    assert_eq!(lib.scan_faces(&m, 10, &|| false).unwrap().photos, 0);
    assert_eq!(lib.people().unwrap().len(), 1);

    // Hidden photos don't count.
    let ids = lib.person_items(p.id).unwrap();
    lib.patch(
        &ids[..1],
        &fg_core::ItemPatch {
            hidden: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(lib.person(p.id).unwrap().count, 1);

    // "Not them": the face leaves and the person, now with one face in a hidden photo,
    // disappears from the list.
    let shown = lib.faces_of(ids[1]).unwrap();
    let f = shown.iter().find(|f| f.person == Some(p.id)).unwrap();
    lib.unassign_face(f.id).unwrap();
    assert!(lib.people().unwrap().is_empty());
    lib.clear_faces().unwrap();
    assert_eq!(lib.faces_pending().unwrap(), 2);
}
